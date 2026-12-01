import { FolderInput } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAgentStore } from '@/desktop/agent-store'
import { cn } from '@/lib/utils'
import { useFolderDrag, watchFolderDrops } from './folder-drop'

/**
 * Takes a folder that the user drops anywhere on the page, in a browser without folder access, and shows where it goes
 * while the user drags it. The agent setup shows its own drop zone.
 */
export function FolderDropOverlay() {
  const over = useFolderDrag((state) => state.over)
  const agentSetup = useAgentStore((state) => state.dialogOpen)
  useEffect(() => watchFolderDrops(), [])
  if (!over || agentSetup) return null
  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60] bg-background/85 p-3">
      <div className="flex size-full items-center justify-center rounded-2xl border-2 border-dashed border-foreground/40 p-4">
        <div className="flex max-w-sm flex-col items-center gap-2 rounded-xl bg-popover px-6 py-5 text-center shadow-lg ring-1 ring-foreground/10">
          <FolderInput className="size-6 text-muted-foreground" />
          <p className="text-[15px] font-medium">Drop the folder to show its diagrams</p>
          <p className="text-[13px] leading-5 text-muted-foreground">
            This browser can only read the folder. New and changed files show at once.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Shows where to drop a folder in the agent setup, with a highlight while files are over the page. */
export function FolderDropZone({ over, children }: { over: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center text-[13px] leading-5',
        over ? 'border-foreground/60 bg-muted' : 'border-foreground/20',
      )}
    >
      <FolderInput aria-hidden className="size-5 text-muted-foreground" />
      {children}
    </div>
  )
}
