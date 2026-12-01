import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DIAGRAM_VERSION, type Diagram } from '@/model/schema'
import { expect, test, type Page } from './fixtures'
import { copyTemplate } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    for (const target of [window, Window.prototype]) {
      delete (target as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker
    }
  })
})

function folderWithDiagram(name: string) {
  const sample = JSON.parse(readFileSync(`src/persistence/formats/v${DIAGRAM_VERSION}.json`, 'utf8')) as {
    diagrams: Diagram[]
  }
  const diagram = sample.diagrams.find((candidate) => candidate.nodes.length > 0)!
  const folder = path.join(mkdtempSync(path.join(tmpdir(), 'followed-')), 'project')
  mkdirSync(folder)
  writeFileSync(path.join(folder, 'd_folder.diagram.json'), JSON.stringify({ ...diagram, id: 'd_folder', name }))
  writeFileSync(path.join(folder, 'notes.md'), '# Notes')
  return folder
}

test('shows a folder only to read in a browser without folder access, with the agent guide', async ({ page }) => {
  const folder = folderWithDiagram('In the folder')
  await page.goto('/')
  await page.getByRole('button', { name: 'a folder of your project' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('This browser only lets the website read a folder')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'Why not in Firefox' })).toHaveAttribute(
    'href',
    'https://github.com/mozilla/standards-positions/issues/154',
  )
  const chooser = page.waitForEvent('filechooser')
  await dialog.getByRole('button', { name: 'Choose a folder instead' }).click()
  await (await chooser).setFiles(folder)

  await expect(dialog).toContainText('read diagrams-guide.md in the "project" folder')
  await expect(dialog).toContainText('but a new file only after you show the folder again')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download the guide' }).click()
  const guide = await download
  expect(guide.suggestedFilename()).toBe('diagrams-guide.md')
  expect(readFileSync(await guide.path(), 'utf8')).toContain('When you add a file, tell the user to do that.')
  await page.keyboard.press('Escape')

  await expect(page.getByText('only to read')).toBeVisible()
  await page.getByRole('link', { name: 'In the folder' }).first().click()
  await expect(page.getByLabel('Diagram name')).toHaveValue('In the folder')
  await expect(page.getByText('Read only', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'All diagrams' }).click()
  await page.getByRole('button', { name: 'Stop showing it' }).first().click()
  await expect(page.getByRole('link', { name: 'In the folder' })).toHaveCount(0)
})

const DROPPED = 'dropped'

function diagramJson(id: string, name: string) {
  const sample = JSON.parse(readFileSync(`src/persistence/formats/v${DIAGRAM_VERSION}.json`, 'utf8')) as {
    diagrams: Diagram[]
  }
  return JSON.stringify({ ...sample.diagrams.find((candidate) => candidate.nodes.length > 0)!, id, name })
}

function changeDroppedFile(page: Page, name: string, text: string | null) {
  return page.evaluate(
    async ({ folder, file, content }) => {
      const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true })
      if (content === null) return directory.removeEntry(file)
      const writable = await (await directory.getFileHandle(file, { create: true })).createWritable()
      await writable.write(content)
      await writable.close()
    },
    { folder: DROPPED, file: name, content: text },
  )
}

/** Drops a folder of the origin private file system on the element, as a file manager drops a folder. */
async function dropFolder(page: Page, selector: string) {
  await page.evaluate(
    async ({ folder, target }) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true })
      const entry = {
        name: folder,
        isFile: false,
        isDirectory: true,
        createReader() {
          let done = false
          return {
            readEntries(resolve: (entries: unknown[]) => void, reject: (error: unknown) => void) {
              if (done) return resolve([])
              done = true
              void (async () => {
                const entries: unknown[] = []
                for await (const [name, handle] of root.entries()) {
                  entries.push(
                    handle.kind === 'file'
                      ? {
                          name,
                          isFile: true,
                          isDirectory: false,
                          file: (ok: (file: File) => void, fail: (error: unknown) => void) =>
                            handle.getFile().then(ok, fail),
                        }
                      : { name, isFile: false, isDirectory: true },
                  )
                }
                resolve(entries)
              })().catch(reject)
            },
          }
        },
      }
      const data = {
        types: ['Files'],
        items: [{ kind: 'file', webkitGetAsEntry: () => entry }],
        dropEffect: 'none',
        getData: () => '',
      }
      for (const type of ['dragenter', 'dragover', 'drop']) {
        const event = new DragEvent(type, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'dataTransfer', { value: data })
        document.querySelector(target)!.dispatchEvent(event)
      }
    },
    { folder: DROPPED, target: selector },
  )
}

test('follows a dropped folder, also an empty one, with its new and removed files', async ({ page }) => {
  await page.goto('/')
  await changeDroppedFile(page, 'notes.md', '# Notes')
  await page.getByRole('button', { name: 'a folder of your project' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Drag a folder of your project here')).toBeVisible()
  await dropFolder(page, '[role="dialog"]')

  await expect(dialog).toContainText(`This tab shows each change in “${DROPPED}”, and each new file.`)
  await expect(dialog).toContainText(`read diagrams-guide.md in the "${DROPPED}" folder`)
  await expect(dialog).not.toContainText('drag the folder onto this window')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download the guide' }).click()
  expect(readFileSync(await (await download).path(), 'utf8')).toContain('The tab also shows a new file')
  await page.keyboard.press('Escape')
  await expect(page.getByText('only to read')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Choose it again' })).toHaveCount(0)

  await changeDroppedFile(page, 'd_new.diagram.json', diagramJson('d_new', 'Added by an agent'))
  await expect(page.getByRole('link', { name: 'Added by an agent' }).first()).toBeVisible()
  await changeDroppedFile(page, 'd_new.diagram.json', diagramJson('d_new', 'Renamed by an agent'))
  await expect(page.getByRole('link', { name: 'Renamed by an agent' }).first()).toBeVisible()
  await changeDroppedFile(page, 'd_new.diagram.json', null)
  await expect(page.getByRole('link', { name: 'Renamed by an agent' })).toHaveCount(0)
})

test('drops a folder anywhere on the library or the editor', async ({ page }) => {
  await page.goto('/')
  await changeDroppedFile(page, 'd_lib.diagram.json', diagramJson('d_lib', 'Dropped on the library'))
  await dropFolder(page, 'main')
  await expect(page.getByRole('link', { name: 'Dropped on the library' }).first()).toBeVisible()
  await expect(page.getByText(`Showing the folder ${DROPPED} only to read`).first()).toBeVisible()

  await page.getByRole('button', { name: 'Stop showing it' }).first().click()
  await page.getByRole('button', { name: 'New diagram' }).click()
  await expect(page.getByLabel('Diagram name')).toBeVisible()
  await dropFolder(page, '[data-editor-canvas]')
  await expect(page.getByRole('link', { name: 'Dropped on the library' }).first()).toBeVisible()
  await expect(page.getByLabel('Diagram name')).toHaveCount(0)
})

test('offers to save a diagram of the tab into the shown folder, and to show another folder', async ({ page }) => {
  await page.goto('/')
  await changeDroppedFile(page, 'd_lib.diagram.json', diagramJson('d_lib', 'In the folder'))
  await dropFolder(page, 'main')
  await expect(page.getByRole('link', { name: 'In the folder' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'New diagram' }).click()
  await page.getByRole('button', { name: 'Connect an agent' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Choose another folder' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Stop showing it' })).toBeVisible()
  await expect(dialog).toContainText('3. Then ask for a diagram')
  await expect(dialog).not.toContainText('is only in this tab')
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: 'All diagrams' }).click()
  await copyTemplate(page, 'Order system')
  await page.getByRole('button', { name: 'Connect an agent' }).click()
  await expect(dialog).toContainText('“Order system” is only in this tab, so Claude Code cannot see it.')

  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download the diagram file' }).click()
  const file = await download
  const id = decodeURIComponent(/#\/d\/([^/?]+)/.exec(page.url())![1]!)
  expect(file.suggestedFilename()).toBe(`${id}.diagram.json`)
  await changeDroppedFile(page, file.suggestedFilename(), readFileSync(await file.path(), 'utf8'))
  await expect(dialog).not.toContainText('is only in this tab')
  await expect(dialog).toContainText(`This tab shows each change in “${DROPPED}”, and each new file.`)
})
