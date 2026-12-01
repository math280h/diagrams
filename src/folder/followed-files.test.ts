import { describe, expect, it } from 'vitest'
import { createDiagram } from '@/model/defaults'
import type { RepositoryEvent } from '@/persistence/repository'
import { droppedFolder, pickedFolder, readFollowedFolder } from './followed-files'

function picked(path: string, read: () => string) {
  return {
    name: path.split('/').at(-1)!,
    webkitRelativePath: path,
    text: async () => read(),
  } as unknown as File
}

function diagramText(name: string) {
  return JSON.stringify({ ...createDiagram(name), id: 'ignored' })
}

/** Returns a directory entry over a map of file names to texts, which a test changes between reads. */
function directory(name: string, files: Map<string, string>, batchSize = 2) {
  const fileEntry = (fileName: string) => ({
    name: fileName,
    isFile: true,
    isDirectory: false,
    file: (resolve: (file: File) => void) => resolve(new File([files.get(fileName) ?? ''], fileName)),
  })
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader() {
      const entries = [...files.keys()].map(fileEntry)
      entries.push({ name: 'old', isFile: false, isDirectory: true } as never)
      return {
        readEntries(resolve: (batch: unknown[]) => void) {
          resolve(entries.splice(0, batchSize))
        },
      }
    },
  } as unknown as FileSystemDirectoryEntry
}

describe('readFollowedFolder', () => {
  it('reads the diagram files at the top of a picked folder and names the folder', async () => {
    const followed = await readFollowedFolder(
      pickedFolder([
        picked('project/d_shop.diagram.json', () => diagramText('Shop')),
        picked('project/notes.md', () => '# Notes'),
        picked('project/old/d_old.diagram.json', () => diagramText('Old')),
      ])!,
    )
    expect(followed.name).toBe('project')
    expect(followed.live).toBe(false)
    expect(followed.repository.location).toEqual({ kind: 'followed-folder', name: 'project' })
    expect(followed.repository.list().map((meta) => meta.id)).toEqual(['d_shop'])
    expect(followed.repository.load('d_shop')?.name).toBe('Shop')
  })

  it('gives a changed file to the repository, and keeps the diagram of a file that it cannot read again', async () => {
    let content = diagramText('Shop')
    let readable = true
    const followed = await readFollowedFolder(
      pickedFolder([
        picked('project/d_shop.diagram.json', () => {
          if (!readable) throw new DOMException('The file changed.', 'NotReadableError')
          return content
        }),
      ])!,
    )
    const events: RepositoryEvent[] = []
    followed.repository.subscribe((event) => events.push(event))

    expect(await followed.poll()).toEqual([])
    expect(events).toEqual([])
    content = diagramText('Store')
    expect(await followed.poll()).toEqual([])
    expect(events).toEqual([{ kind: 'changed', id: 'd_shop' }])
    expect(followed.repository.load('d_shop')?.name).toBe('Store')

    readable = false
    expect(await followed.poll()).toEqual(['d_shop'])
    expect(followed.repository.load('d_shop')?.name).toBe('Store')
    readable = true
    expect(await followed.poll()).toEqual([])
  })

  it('saves nowhere, and gives no picked folder for an empty pick', async () => {
    const followed = await readFollowedFolder(
      pickedFolder([picked('project/d_a.diagram.json', () => diagramText('A'))])!,
    )
    expect(followed.repository.save({ ...createDiagram('A'), id: 'd_a', name: 'Changed here' })).toEqual({ ok: true })
    expect(followed.repository.load('d_a')?.name).toBe('Changed here')
    expect(pickedFolder([])).toBeNull()
  })

  it('reads a dropped folder again at each poll, so new and removed files show', async () => {
    const files = new Map([
      ['d_a.diagram.json', diagramText('A')],
      ['notes.md', '# Notes'],
      ['d_b.diagram.json', diagramText('B')],
    ])
    const followed = await readFollowedFolder(droppedFolder(directory('project', files)))
    expect(followed.name).toBe('project')
    expect(followed.live).toBe(true)
    expect(followed.repository.list().map((meta) => meta.id)).toEqual(expect.arrayContaining(['d_a', 'd_b']))
    expect(followed.repository.list()).toHaveLength(2)

    const events: RepositoryEvent[] = []
    followed.repository.subscribe((event) => events.push(event))
    files.set('d_c.diagram.json', diagramText('C'))
    files.delete('d_a.diagram.json')
    files.set('d_b.diagram.json', diagramText('B2'))
    expect(await followed.poll()).toEqual([])
    expect(events).toEqual(
      expect.arrayContaining([
        { kind: 'changed', id: 'd_c' },
        { kind: 'changed', id: 'd_b' },
        { kind: 'changed', id: 'd_a' },
      ]),
    )
    expect(followed.repository.load('d_a')).toBeNull()
    expect(followed.repository.load('d_b')?.name).toBe('B2')
    expect(followed.repository.load('d_c')?.name).toBe('C')
    expect(followed.fileIds()).toEqual(['d_b', 'd_c'])
  })

  it('shows an empty dropped folder', async () => {
    const files = new Map<string, string>()
    const followed = await readFollowedFolder(droppedFolder(directory('diagrams', files)))
    expect(followed.name).toBe('diagrams')
    expect(followed.repository.list()).toEqual([])
    files.set('d_new.diagram.json', diagramText('New'))
    await followed.poll()
    expect(followed.repository.load('d_new')?.name).toBe('New')
  })
})
