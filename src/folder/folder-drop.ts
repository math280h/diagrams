import { toast } from 'sonner'
import { create } from 'zustand'
import { folderInDrop, followDroppedFolder } from './followed-folder'
import { canFollowFolder } from './support'

/** Tells whether the user drags files from outside over the page, in a browser that shows a dropped folder. */
export const useFolderDrag = create<{ over: boolean }>(() => ({ over: false }))

function setOver(over: boolean) {
  if (useFolderDrag.getState().over !== over) useFolderDrag.setState({ over })
}

function takeDrop(data: DataTransfer | null) {
  const folder = folderInDrop(data)
  if (folder) {
    void followDroppedFolder(folder)
    return
  }
  toast.error('Drop a folder, not a file.', { description: 'The website shows the diagram files of the folder.' })
}

/**
 * Shows a folder that the user drops anywhere on the page only to read, in a browser without folder access. Drags that
 * start on the page and drops that a page element takes stay as they are.
 *
 * @returns A function that stops it.
 */
export function watchFolderDrops(): () => void {
  if (!canFollowFolder()) return () => undefined
  const stop = new AbortController()
  const options = { signal: stop.signal }
  let dragFromPage = false
  const carriesFiles = (event: DragEvent) => !dragFromPage && event.dataTransfer?.types.includes('Files') === true
  window.addEventListener('dragstart', () => (dragFromPage = true), options)
  window.addEventListener('dragend', () => (dragFromPage = false), options)
  window.addEventListener(
    'dragover',
    (event) => {
      if (!carriesFiles(event)) return
      event.preventDefault()
      event.dataTransfer!.dropEffect = 'copy'
      setOver(true)
    },
    options,
  )
  window.addEventListener(
    'dragleave',
    (event) => {
      if (event.relatedTarget === null) setOver(false)
    },
    options,
  )
  window.addEventListener(
    'drop',
    (event) => {
      setOver(false)
      const ours = !event.defaultPrevented && carriesFiles(event)
      dragFromPage = false
      if (!ours) return
      event.preventDefault()
      takeDrop(event.dataTransfer)
    },
    options,
  )
  return () => stop.abort()
}
