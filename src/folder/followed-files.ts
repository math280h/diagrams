import type { StoredFile } from '@/desktop/contract'
import { createCachedRepository, type CachedRepository } from '@/persistence/cached-repository'
import { idOfFile } from '@/persistence/diagram-file-name'

interface DiagramFile {
  id: string
  file: File
}

/** A folder that this browser can only read. */
export interface FolderSource {
  name: string
  /** If true, each {@link FolderSource.list} reads the folder again, so new and removed files show. */
  live: boolean
  /** Returns the diagram files at the top of the folder. */
  list(): Promise<DiagramFile[]>
}

/**
 * Returns the folder of the files from a folder input. The list of files stays as it was at the pick.
 *
 * @returns `null` if the input gave no files, because the folder is empty.
 */
export function pickedFolder(files: readonly File[]): FolderSource | null {
  const name = files[0]?.webkitRelativePath.split('/')[0]
  if (!name) return null
  const diagrams = files.flatMap((file) => {
    const id = file.webkitRelativePath.split('/').length === 2 ? idOfFile(file.name) : null
    return id === null ? [] : [{ id, file }]
  })
  return { name, live: false, list: async () => diagrams }
}

function readEntries(reader: FileSystemDirectoryReader) {
  return new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
}

function fileOf(entry: FileSystemFileEntry) {
  return new Promise<File | null>((resolve) => entry.file(resolve, () => resolve(null)))
}

/** Returns a folder that the user dropped on the page. Each list reads the folder again. */
export function droppedFolder(folder: FileSystemDirectoryEntry): FolderSource {
  return {
    name: folder.name,
    live: true,
    async list() {
      const reader = folder.createReader()
      const entries: FileSystemEntry[] = []
      // readEntries gives the entries in batches. An empty batch is the end.
      for (let batch = await readEntries(reader); batch.length > 0; batch = await readEntries(reader)) {
        entries.push(...batch)
      }
      const diagrams: DiagramFile[] = []
      for (const entry of entries) {
        const id = entry.isFile ? idOfFile(entry.name) : null
        const file = id === null ? null : await fileOf(entry as FileSystemFileEntry)
        if (id !== null && file) diagrams.push({ id, file })
      }
      return diagrams
    },
  }
}

export interface FollowedFolder {
  name: string
  /** If true, new and removed files show at the next {@link FollowedFolder.poll}. */
  live: boolean
  repository: CachedRepository
  /**
   * Returns the ids of the diagram files in the folder at the last read. A diagram that the user makes in the tab is
   * not one of them.
   */
  fileIds(): string[]
  /**
   * Reads the folder again and gives each change to the repository as a change from outside.
   *
   * @returns The ids of the files that the browser could not read again. Their diagrams stay as they were.
   * @throws DOMException If the browser cannot list the folder, for example after a move or a delete of the folder.
   */
  poll(): Promise<string[]>
}

async function readTexts(source: FolderSource) {
  const texts = new Map<string, string | null>()
  // Firefox reads a picked file from the disk at each read, so a later read gives the new content.
  for (const { id, file } of await source.list()) texts.set(id, await file.text().catch(() => null))
  return texts
}

/** Reads the diagram files of a folder that this browser can only read. Saves of the repository go nowhere. */
export async function readFollowedFolder(source: FolderSource): Promise<FollowedFolder> {
  const last = new Map<string, string>()
  const stored: StoredFile[] = []
  const first = await readTexts(source)
  let fileIds = [...first.keys()].toSorted()
  for (const [id, text] of first) {
    if (text === null) continue
    last.set(id, text)
    stored.push({ id, text })
  }
  const repository = createCachedRepository({
    location: { kind: 'followed-folder', name: source.name },
    files: stored,
    sink: { write: async () => undefined, remove: async () => undefined },
  })
  return {
    name: source.name,
    live: source.live,
    repository,
    fileIds: () => fileIds,
    async poll() {
      const texts = await readTexts(source)
      fileIds = [...texts.keys()].toSorted()
      const unreadable: string[] = []
      for (const [id, text] of texts) {
        if (text === null) {
          unreadable.push(id)
        } else if (last.get(id) !== text) {
          last.set(id, text)
          repository.applyExternal({ kind: 'changed', id, text })
        }
      }
      for (const id of last.keys()) {
        if (texts.has(id)) continue
        last.delete(id)
        repository.applyExternal({ kind: 'removed', id })
      }
      return unreadable
    },
  }
}
