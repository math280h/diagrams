import { useRouterState } from '@tanstack/react-router'
import { AppWindow, ArrowUpRight, CircleCheck, TriangleAlert } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAgentHistory, useAgentStore } from '@/desktop/agent-store'
import { CommandBlock } from '@/components/CommandBlock'
import { DesktopDownloadLink } from '@/desktop/DesktopDownloadLink'
import { CONNECT_AGENT_LINK } from '@/desktop/constants'
import { findRunningApp, useKnowsDesktopApp } from '@/desktop/open-in-app'
import { downloadBlob } from '@/lib/download'
import { relativeTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { repository } from '@/persistence/active-repository'
import { serializeDiagram } from '@/persistence/cached-repository'
import { fileOfId } from '@/persistence/diagram-file-name'
import { useDoc } from '@/store/doc-store'
import { currentDiagram, flushPendingSave } from '@/store/document'
import { AGENT_FOLDER, claudeInstruction, fileGuideInstruction } from './agent-paths'
import { FolderDropZone } from './FolderDrop'
import { useFolderDrag } from './folder-drop'
import { pickFolder, reopenFolder, useFolderSettings, useFolderStore } from './folder-store'
import { canFollowFolder, followFolder, stopFollowing } from './followed-folder'
import { canOpenFolder } from './support'

function downloadGuide(live: boolean) {
  void import('./agent-guide').then((guide) => guide.downloadFileGuide(live))
}

function downloadIcons() {
  void import('./agent-guide').then((guide) => guide.downloadIconList())
}

function StatusLine({ tone, text }: { tone: 'ok' | 'error' | 'muted'; text: string }) {
  return (
    <p className="flex items-start gap-2 text-[13px] leading-5">
      <span
        aria-hidden
        className={cn(
          'mt-[7px] size-1.5 shrink-0 rounded-full',
          tone === 'ok' ? 'bg-ok' : tone === 'error' ? 'bg-destructive' : 'bg-muted-foreground',
        )}
      />
      <span className={cn('min-w-0 break-all', tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
        {text}
      </span>
    </p>
  )
}

const EDITOR_PATH = /^\/d\/([^/]+)$/

/** Returns the diagram that the editor shows, or `null`. */
function useOpenDiagram(): { id: string; name: string; empty: boolean } | null {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const name = useDoc((state) => state.name)
  const empty = useDoc((state) => state.nodes.length === 0)
  const match = EDITOR_PATH.exec(pathname)
  return match?.[1] ? { id: decodeURIComponent(match[1]), name, empty } : null
}

/** Returns the diagram that the editor shows from the storage of this browser, or `null`. */
function useOpenBrowserDiagram() {
  const open = useOpenDiagram()
  return repository().location.kind === 'browser' ? open : null
}

/**
 * Returns the diagram that the editor shows if it has content that is only in this tab, not in a file of the folder that
 * the tab reads.
 */
function useOpenTabDiagram() {
  const open = useOpenDiagram()
  const fileIds = useFolderStore((state) => state.fileIds)
  if (!open || open.empty || repository().location.kind !== 'followed-folder' || fileIds.includes(open.id)) return null
  return open
}

/** Downloads the open diagram as the folder keeps it, so that the file in the folder is the same diagram. */
function downloadOpenDiagram() {
  flushPendingSave()
  const diagram = currentDiagram()
  downloadBlob(new Blob([serializeDiagram(diagram)], { type: 'application/json' }), fileOfId(diagram.id))
}

function OpenFolderSteps() {
  const open = useOpenBrowserDiagram()
  return (
    <div className="space-y-3 text-[13px] leading-5 text-muted-foreground">
      <p>
        1. Open a folder in your project, for example <span className="font-mono">docs/diagrams</span>. The website
        keeps the diagrams there as files{open ? `, and copies “${open.name}” into it for Claude Code` : ''}. The
        diagrams in this browser stay here for later.
      </p>
      <Button variant="secondary" onClick={() => void pickFolder({ agents: true, copy: open ? [open.id] : [] })}>
        {open ? `Open a folder and copy “${open.name}”` : 'Open a folder'}
      </Button>
      <p>2. Then add one line to the CLAUDE.md of your project. This window shows it when the folder is open.</p>
    </div>
  )
}

function AgentStatus({ name, agents }: { name: string; agents: boolean }) {
  const lastCallAt = useAgentHistory((state) => state.lastCallAt)
  const problem = useFolderStore((state) => state.problem)
  if (problem) return <StatusLine tone="error" text={problem} />
  if (!agents) return <StatusLine tone="muted" text={`Agents cannot use “${name}”. Turn it on below.`} />
  const lastCall = lastCallAt === null ? '' : `. Last agent call ${relativeTime(lastCallAt)}`
  return <StatusLine tone="ok" text={`Agents can work in “${name}”${lastCall}`} />
}

function ReopenSteps({ name, status }: { name: string; status: 'needs-permission' | 'missing' }) {
  const problem = useFolderStore((state) => state.problem)
  return (
    <div className="space-y-3 text-[13px] leading-5 text-muted-foreground">
      {status === 'missing' ? (
        <StatusLine
          tone="error"
          text={`The folder “${name}” is gone or cannot be read${problem ? `: ${problem}` : '.'}`}
        />
      ) : (
        <p>
          Your diagrams are in the folder <span className="font-mono">{name}</span>. After a browser restart, the
          browser asks again before the website may use it. Agents can work there again once you allow it.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {status === 'needs-permission' && (
          <Button variant="secondary" onClick={() => void reopenFolder({ agentSteps: true })}>
            Open “{name}” again
          </Button>
        )}
        <Button
          variant={status === 'missing' ? 'secondary' : 'ghost'}
          onClick={() => void pickFolder({ agents: true })}
        >
          Choose another folder
        </Button>
      </div>
    </div>
  )
}

function AgentSteps({ name }: { name: string }) {
  const agents = useFolderSettings((state) => state.agents)
  return (
    <div className="space-y-4">
      <AgentStatus name={name} agents={agents} />
      <label className="flex items-center justify-between gap-4 text-[13px]">
        <span>Let agents use this folder</span>
        <Switch checked={agents} onCheckedChange={(checked) => useFolderSettings.setState({ agents: checked })} />
      </label>
      {agents && (
        <>
          <CommandBlock
            label="Add this line to the CLAUDE.md of your project, or give it to Claude Code at the start"
            value={claudeInstruction(name)}
          />
          <p className="text-[13px] leading-5 text-muted-foreground">
            Then ask for a diagram. Keep this tab open while Claude works: the tools run here, and you see each change.
            The website keeps the guide, the tool list and the icon list in{' '}
            <span className="font-mono">
              {name}/{AGENT_FOLDER}
            </span>
            .
          </p>
        </>
      )}
    </div>
  )
}

const MOZILLA_POSITION_URL = 'https://github.com/mozilla/standards-positions/issues/154'

function Browsers({ or = false }: { or?: boolean }) {
  return (
    <>
      <strong className="font-medium text-foreground">Chrome</strong> {or ? 'or' : 'and'}{' '}
      <strong className="font-medium text-foreground">Microsoft Edge</strong>
    </>
  )
}

function Note({ ok, title, children }: { ok: boolean; title: string; children: ReactNode }) {
  const Icon = ok ? CircleCheck : TriangleAlert
  return (
    <div
      className={cn(
        'flex gap-3 rounded-lg border px-3.5 py-3 text-[13px] leading-5',
        ok ? 'border-ok/30 bg-ok/10' : 'border-warn/40 bg-warn/10',
      )}
    >
      <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', ok ? 'text-ok' : 'text-warn')} />
      <div className="space-y-1">
        <p className="font-medium text-foreground">{title}</p>
        <p className="text-muted-foreground">{children}</p>
      </div>
    </div>
  )
}

/** Says how well this browser supports a folder: fully in Chrome and Microsoft Edge, only to read elsewhere. */
function BrowserSupportNote() {
  if (canOpenFolder()) {
    return (
      <Note ok title="This browser supports folders">
        <Browsers /> let the website read and write a folder, so Claude Code gets all the tools.
      </Note>
    )
  }
  return (
    <Note ok={false} title="Full folder support needs Chrome or Microsoft Edge">
      This browser only lets the website read a folder. Claude Code changes the diagram files and this tab shows each
      change, but the tab cannot save your own changes or run the diagram tools. <Browsers /> can, and so can the
      desktop app.{' '}
      <a
        href={MOZILLA_POSITION_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-0.5 font-medium text-foreground hover:underline"
      >
        Why not in Firefox <ArrowUpRight aria-hidden className="size-3.5" />
      </a>
    </Note>
  )
}

function DesktopSteps() {
  const knownApp = useKnowsDesktopApp()
  const [running, setRunning] = useState(false)
  useEffect(() => {
    let current = true
    void findRunningApp().then((found) => {
      if (current) setRunning(found)
    })
    return () => {
      current = false
    }
  }, [])
  return (
    <div className="space-y-3 text-[13px] leading-5 text-muted-foreground">
      <p>
        The desktop app keeps the diagrams as files on your computer and runs an MCP server. Claude Code, Claude Desktop
        and other MCP clients connect to it with all the tools and skills, and no browser tab has to stay open.
      </p>
      {knownApp ? (
        <>
          <Note
            ok
            title={
              running
                ? 'The desktop app is running on this computer'
                : 'You have used the desktop app from this browser'
            }
          >
            The button opens the app at Connect an agent, with the commands for the Claude Code plugin or any MCP
            client.
          </Note>
          <div className="flex flex-wrap items-center gap-3">
            <a href={CONNECT_AGENT_LINK} className={buttonVariants({ variant: 'secondary' })}>
              <AppWindow /> Connect an agent in the app
            </a>
            <DesktopDownloadLink variant="ghost" />
          </div>
        </>
      ) : (
        <>
          <p>
            1. Install the desktop app. This needs an install: where you cannot install anything, use a folder here.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <DesktopDownloadLink variant="secondary" allDownloads />
          </div>
          <p>
            2. In the app, choose Connect an agent. It gives the commands for the Claude Code plugin, or for any MCP
            client.
          </p>
          <p>
            Already installed?{' '}
            <a href={CONNECT_AGENT_LINK} className="font-medium text-foreground hover:underline">
              Connect an agent in the app
            </a>
          </p>
        </>
      )}
    </div>
  )
}

function ShowFolderSteps({ dropping }: { dropping: boolean }) {
  const open = useOpenBrowserDiagram()
  return (
    <div className="space-y-3 text-[13px] leading-5 text-muted-foreground">
      {open && !open.empty && (
        <>
          <p>
            1. Download “{open.name}” and move the file into a folder of your project, so that Claude Code can change
            it.
          </p>
          <Button variant="secondary" onClick={downloadOpenDiagram}>
            Download the diagram file
          </Button>
          <p>2. Then drag that folder here.</p>
        </>
      )}
      <FolderDropZone over={dropping}>
        <p className="text-foreground">
          Drag a folder of your project here, for example <span className="font-mono">docs/diagrams</span>
        </p>
        <p>This tab then shows its diagram files, also the files that Claude Code adds.</p>
        <Button variant="outline" size="sm" className="mt-1" onClick={() => void followFolder()}>
          Choose a folder instead
        </Button>
        <p className="text-xs">A chosen folder shows only the files that are in it now.</p>
      </FolderDropZone>
    </div>
  )
}

function FollowedStatus({ name, live }: { name: string; live: boolean }) {
  const problem = useFolderStore((state) => state.problem)
  if (problem) return <StatusLine tone="error" text={problem} />
  const newFiles = live ? 'and each new file' : 'but a new file only after you show the folder again'
  return <StatusLine tone="ok" text={`This tab shows each change in “${name}”, ${newFiles}.`} />
}

function FolderAction({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <Button variant="link" size="xs" className="px-0" onClick={onClick}>
      {children}
    </Button>
  )
}

function FollowedFolder({ name, live, dropping }: { name: string; live: boolean; dropping: boolean }) {
  return (
    <div
      className={cn(
        '-mx-3 space-y-0.5 rounded-lg border border-dashed px-3 py-1.5',
        dropping ? 'border-foreground/60 bg-muted' : 'border-transparent',
      )}
    >
      <FollowedStatus name={name} live={live} />
      <p className="flex flex-wrap items-center gap-x-3 pl-3.5 text-[13px] text-muted-foreground">
        {dropping ? (
          <span className="py-1 text-foreground">Drop the folder to show it in place of “{name}”.</span>
        ) : (
          <>
            <span>To show another folder, drag it here.</span>
            <FolderAction onClick={() => void followFolder()}>Choose another folder</FolderAction>
            <FolderAction onClick={() => void stopFollowing()}>Stop showing it</FolderAction>
          </>
        )}
      </p>
    </div>
  )
}

function SaveTabDiagram({ name, live }: { name: string; live: boolean }) {
  const open = useOpenTabDiagram()
  if (!open) return null
  return (
    <div className="space-y-2 rounded-lg border border-warn/40 bg-warn/10 px-3.5 py-3 text-[13px] leading-5">
      <p className="text-foreground">
        “{open.name}” is only in this tab, so Claude Code cannot see it. Download it and move the file into{' '}
        <span className="font-mono">{name}</span>
        {live ? '.' : ', then drag the folder here again.'}
      </p>
      <Button variant="secondary" size="sm" onClick={downloadOpenDiagram}>
        Download the diagram file
      </Button>
    </div>
  )
}

function ReadOnlySteps({ dropping }: { dropping: boolean }) {
  const status = useFolderStore((state) => state.status)
  const name = useFolderStore((state) => state.name)
  const live = useFolderStore((state) => state.live)
  if (status !== 'following' || !name) return <ShowFolderSteps dropping={dropping} />
  return (
    <div className="space-y-4">
      <FollowedFolder name={name} live={live} dropping={dropping} />
      <SaveTabDiagram name={name} live={live} />
      <div className="space-y-2 text-[13px] leading-5 text-muted-foreground">
        <p>
          1. Download the guide and move it into <span className="font-mono">{name}</span>. It tells Claude Code the
          diagram format. For icons of products and services, move the icon list there too.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadGuide(live)}>
            Download the guide
          </Button>
          <Button variant="ghost" onClick={downloadIcons}>
            Download the icon list
          </Button>
        </div>
      </div>
      <CommandBlock label="2. Add this line to the CLAUDE.md of your project" value={fileGuideInstruction(name)} />
      <p className="text-[13px] leading-5 text-muted-foreground">
        3. Then ask for a diagram, and keep this tab open while Claude works.
        {!live && ' To see a file that Claude adds, drag the folder onto this window.'}
      </p>
    </div>
  )
}

function FolderSteps({ dropping }: { dropping: boolean }) {
  const status = useFolderStore((state) => state.status)
  const name = useFolderStore((state) => state.name)
  if (canFollowFolder()) return <ReadOnlySteps dropping={dropping} />
  if (!canOpenFolder()) {
    return (
      <p className="text-[13px] leading-5 text-muted-foreground">
        This needs Chrome or Edge, which let a website use a folder. In this browser, use the desktop app.
      </p>
    )
  }
  if (status === 'open' && name) return <AgentSteps name={name} />
  if ((status === 'needs-permission' || status === 'missing') && name)
    return <ReopenSteps name={name} status={status} />
  return <OpenFolderSteps />
}

/**
 * Explains on the website the two ways to connect an agent: a folder of the project in this browser, and the desktop
 * app with its MCP server.
 */
export function FolderAgentDialog() {
  const dialogOpen = useAgentStore((state) => state.dialogOpen)
  const knownApp = useKnowsDesktopApp()
  const status = useFolderStore((state) => state.status)
  const over = useFolderDrag((state) => state.over)
  return (
    <Dialog open={dialogOpen} onOpenChange={(open) => useAgentStore.setState({ dialogOpen: open })}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Connect an agent</DialogTitle>
          <DialogDescription>
            Agents such as Claude Code can read, change and render your diagrams while you watch. An agent sends the
            diagrams that it reads to its model provider, like the rest of your chat with it.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue={knownApp && status === 'none' ? 'desktop' : 'folder'}>
          <TabsList>
            <TabsTrigger value="folder">In this browser</TabsTrigger>
            <TabsTrigger value="desktop">Desktop app</TabsTrigger>
          </TabsList>
          <TabsContent value="folder" className="space-y-4 pt-3">
            {status === 'none' && <BrowserSupportNote />}
            <FolderSteps dropping={over} />
          </TabsContent>
          <TabsContent value="desktop" className="pt-3">
            <DesktopSteps />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
