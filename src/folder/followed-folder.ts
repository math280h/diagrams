import { toast } from 'sonner'
import { errorMessage } from '@/lib/error-message'
import { pickFolderFiles } from '@/lib/download'
import { switchRepository } from '@/persistence/bootstrap'
import { localRepository } from '@/persistence/repository'
import { router } from '@/router'
import { reportError } from '@/store/problem-store'
import { useFolderStore } from './folder-store'
import { droppedFolder, pickedFolder, readFollowedFolder, type FolderSource } from './followed-files'
export { canFollowFolder } from './support'

const POLL_MS = 1000
const UNREADABLE_PROBLEM =
  'This browser cannot read some files of the folder now. If they were deleted, show the folder again.'

let timer: ReturnType<typeof setInterval> | undefined

function setReadState(problem: string | null, fileIds: string[]) {
  const state = useFolderStore.getState()
  if (state.problem !== problem) useFolderStore.setState({ problem })
  if (state.fileIds.join('/') !== fileIds.join('/')) useFolderStore.setState({ fileIds })
}

async function follow(source: FolderSource) {
  let followed
  try {
    followed = await readFollowedFolder(source)
  } catch (error) {
    reportError('Could not show the folder.', error)
    return
  }
  await router.navigate({ to: '/' })
  clearInterval(timer)
  switchRepository(followed.repository)
  useFolderStore.setState({
    status: 'following',
    name: followed.name,
    live: followed.live,
    problem: null,
    fileIds: followed.fileIds(),
  })
  let polling = false
  const ownTimer = setInterval(() => {
    if (polling) return
    polling = true
    void followed
      .poll()
      .then(
        (unreadable) => (unreadable.length === 0 ? null : UNREADABLE_PROBLEM),
        (error: unknown) => `This browser cannot read the folder: ${errorMessage(error)}`,
      )
      .then((problem) => {
        if (timer === ownTimer) setReadState(problem, followed.fileIds())
      })
      .finally(() => {
        polling = false
      })
  }, POLL_MS)
  timer = ownTimer
}

/** Asks the user for a folder, then shows its diagram files only to read and follows their changes. */
export async function followFolder() {
  const files = await pickFolderFiles()
  if (files === null) return
  const source = pickedFolder(files)
  if (!source) {
    toast.error('The folder is empty.', {
      description: 'In this browser, the picker cannot show an empty folder. Drag the folder onto this page instead.',
    })
    return
  }
  await follow(source)
}

/**
 * Returns the folder in a drop, or `null`. Call it in the drop event: the browser empties the data after the event.
 */
export function folderInDrop(data: DataTransfer | null): FileSystemDirectoryEntry | null {
  for (const item of data?.items ?? []) {
    const entry = item.kind === 'file' ? item.webkitGetAsEntry() : null
    if (entry?.isDirectory) return entry as FileSystemDirectoryEntry
  }
  return null
}

/** Shows the diagram files of a folder that the user dropped on the page, with its new and removed files. */
export async function followDroppedFolder(folder: FileSystemDirectoryEntry) {
  await follow(droppedFolder(folder))
}

/** Stops showing the folder and shows the diagrams in this browser again. */
export async function stopFollowing() {
  await router.navigate({ to: '/' })
  clearInterval(timer)
  timer = undefined
  switchRepository(localRepository)
  useFolderStore.setState({ status: 'none', name: null, problem: null, live: false, fileIds: [] })
}
