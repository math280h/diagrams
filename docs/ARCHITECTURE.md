# Architecture

## Goal

A free, frontend-only tool for animated diagrams of software systems and user flows, for talks and READMEs. Traffic
moves along connections; a flow walks a user through the system while the camera follows.

[BUILD.md](BUILD.md) covers the build, the package rules, the tests, CI, the installers and their signatures, the
container images and the supply chain.

## Stack and why

- **Build**: Vite 8 (Rolldown, Oxc), `@vitejs/plugin-react` 6, React Compiler 1.0. HMR; the compiler removes manual
  memoization.
- **Language**: TypeScript 7. Native compiler for `tsc -b`.
- **Canvas**: `@xyflow/react` 12 (MIT). Plain React and HTML nodes, full CSS control. Not tldraw (paid licence or
  watermark) or Excalidraw (hand-drawn).
  - React Flow renders a node or an edge again when its object changes. `DiagramCanvas` keeps the same object for each
    node and edge that does not change, so a drag renders only the dragged node and its edges.
- **UI**: Tailwind 4, shadcn CLI 4 with Base UI, lucide icons. Tokens in CSS variables.
- **State**: zustand 5 + immer 11. One central document store; immutable snapshots make undo cheap.
- **Validation**: zod 4 for stored and imported data, with versioned migrations.
- **Routing**: TanStack Router, hash history. Typed params; deep links work on any static host.
- **Motion**: own rAF engine for the canvas, `motionValue` from `motion` 14. The engine needs real elapsed time; export
  needs exact frames. Motion limits each step to 40 ms.
- **Layout**: elkjs 0.12 and an own grid and edge router, in a web worker. ELK layers flows. The grid places groups
  that ELK stacks badly. The router keeps edges out of groups that hold neither end.
- **Image export**: `@zumer/snapdom` 3.7. DOM capture that embeds fonts. The website uses it for all images and video
  frames. The desktop app uses it for SVG, and for images and video frames that the capture window cannot make (see
  "Capture window").
- **Video export**: mediabunny 1.66 (MP4 H.264, WebM VP9), a WebCodecs muxer. `creationTime: null` keeps the export
  time out of the file, because mediabunny writes the current time by default.
- **GIF export**: modern-gif 2.1, a maintained encoder with a worker.
- **Mermaid import**: `mermaid` 12, which the app loads on demand. `getDiagramFromText` + `db.getData()` parse
  flowcharts without a render.
- **Packages, lint and tests**: pnpm 12, oxlint, oxfmt, Vitest 5 (node and Chromium browser mode), Playwright. See
  [BUILD.md](BUILD.md).
- **Desktop**: Electron 45. Vite builds main and preload. It uses the same Chromium as the tests, so export and capture
  match the browser. Node runs the agent server.
- **Agent server**: `@vitemcp/server` (MCP over HTTP), hono. Tools come from the zod schemas; the same loopback server
  also takes diagrams from the website.

Ruled out:

- **GSAP**: free licence forbids visual animation builders like this app that compete with Webflow; Webflow can end
  it.
- **Theatre.js**: no release since 2024; AGPL studio.
- **html-to-image**: no release in more than a year; React Flow pins an old version.
- **modern-screenshot, html2canvas-pro**: for one PNG capture of a stage with 1,694 nodes, modern-screenshot stops with
  "Invalid string length" and html2canvas-pro takes 145 s. snapdom takes 8.5 s to 10 s for the same capture.
- **libavoid-js, MSAGL (edge routers)**: libavoid-js has no cluster API in JavaScript, so routes cross groups that hold
  neither end. MSAGL routes cross cards inside groups.
- **TALA (D2)**: 11.5 MB browser bundle; needs D2 text.
- **Tauri 2**: WebKit on macOS and Linux, so export and capture need tests on a second engine; the agent server needs
  Rust or a sidecar.

## Visual language

The visual system is in `DESIGN.md` at the repository root.

- Node kinds (card field `form`) show in the outline: service, data store, queue or stream, client, external system,
  function.
- Groups are boundaries. `kind` points into `src/model/boundaries.ts`: AWS, Azure, Google Cloud, Kubernetes, general
  and custom kinds.
  - Each kind has a family (scope, logical, location, zone, network, subnet, security, runtime) that sets the line
    pattern, a default colour, an icon and an example detail.
  - Canvas label: kind, name, detail (such as an account id or address range).
  - The boundary palette has no walkthrough blue; `boundaryColors` turns it off.
  - A boundary from the insert menu wraps the selected nodes.
- The default Light and Dark themes: black and white with one signal colour. App chrome and default canvas: Host
  Grotesk at 400 and 500, Fragment Mono for values that people copy. Other themes can use other colours (see
  "Themes").
- In the default themes, signal blue is only the walkthrough colour, the focus ring and the app mark token. No other
  palette has a saturated blue. Each other theme has its own signal colour, and it moves a status colour of the same
  hue to another hue.
- High contrast is a mark on a theme (`contrast: high`): text 7:1, lines 4.5:1. The built-in Light high contrast and
  Dark high contrast themes have it. A theme without the mark has no high contrast form.
- Nodes separate from the ground by fill; the outline is a quiet edge. Outlines alone put all elements on one plane.
- New edges: right angles with rounded corners (`smooth`); Bezier curves look like default React Flow edges.
  `routeAround` takes `smooth` and `step` edges around the nodes (see "Routing on the canvas").
- Edge protocol: HTTP, RPC, database or messaging. With `auto`, `detectProtocol` reads it from the label ("HTTPS",
  "gRPC", "SQL", "publish"); the properties panel can set it.
  - It colours the line, arrow, traffic and label; `protocolColors` turns this off.
  - In playback, visited and active edges are 2 px, in the brighter text colour of their protocol.
  - Token dot and label take the colour of the current hop, or the last hop while the token rests on a node.
  - Signal blue: edges without a protocol, the token before its first hop. In a spotlight flow, idle edges recede to
    the neutral line.
- The grid is an editing aid. Present and library previews do not draw it; exports draw it only when the user turns it
  on.
- Details on cards, shapes and boundaries: owner, plain-text description, links to code, docs or dashboards. The
  canvas does not draw them, so a diagram stays readable.
  - Present and exported web pages (`DiagramCanvas` with `details`): a dot marks nodes with details. A card shows on
    hover. A click pins it until Escape or a canvas click.
  - One canvas overlay shows the card. It uses the node position and the viewport transform, so it follows the
    camera at a fixed text size.
  - Hover state is outside React (`details-hover.ts`), so a hover renders only the card.
  - Links open only `http`, `https` or `mailto` (`safeLinkUrl`): exported pages give them to other readers. A bare host
    (`github.com/acme/api`) gets `https://`.
- `opens` on a card or boundary opens another diagram, for example the components of a container.
  - Zoom button where the canvas can open diagrams (`CanvasMode.openDiagram`) and the library has the diagram.
  - Editor: opens its editor. Present: the camera zooms into the node, the stage fades, and the inner Present opens
    with a way back (`from` in the address).
  - No zoom button on exported pages, share links and image exports: they carry no other diagrams. An empty `opens`
    opens nothing.
- `Template.inside` holds the diagrams that template nodes open, for example the C4 containers behind the C4 system
  context.
  - Fixed ids. `templateCopies` gives each copy new ids and points `opens` at them.
  - The template tests and `scripts/template-files.mjs` check them (`templateDiagrams`).
  - The template page has no zoom button: the inner diagram is in the library only after a copy.
- Cards and shapes can take a colour, to group nodes by team or kind across boundaries.
  - Boundary palette (`COLORS` in `src/model/colors.ts`), so a node and a boundary of one team share a hue. Neutral by
    default.
  - The hue mixes into fill, outline (`--dg-hue-fill`, `--dg-hue-line`, lower in the light theme) and line icon.
    Official cloud icons keep their colours.
  - Flow states win: an active node gets the signal ring; an idle node in a spotlight flow recedes.
  - `boundaryColors` does not turn node colours off: a node colour is always a user choice.
  - Several selected nodes take a colour in one undo step (properties panel or context menu).
- A flow plays as a log: one line for each step (offset, element, event, latency, caption).
  - Warn and error levels colour the event. The line under the pointer marks its node or edge.
  - No latency column when no step has a latency (user flows).
  - A double-click on an offset, or F2, changes when the step starts. A step stores a duration and no start, so the
    step before it on its track takes the difference (`startChanges`). The later steps move, as on the timeline; with
    Alt+Enter the step also takes the difference, so they stay.
  - Present, the player pages and video exports show the caption of each step in the caption style of the flow or the
    step. The styles are a callout card next to the step, a subtitle, a bar at the bottom or the top, and none. New
    flows start with callouts, because a reader looks at the token and not at the edge of the screen.
  - Engine insets keep the camera target clear of the bars and the subtitle that the played steps use
    (`captionSpace`). Callouts need no space.
  - An overview step has no node or edge to point at, so its callout shows as a subtitle. A side step gets its own
    callout at its own node or edge.
- Flow panel views: log, sequence, timeline. `SequenceView` draws a lifeline for each node the flow reaches, in that
  order. Each step is a row: solid arrow for a call, dashed arrow for a response (`reversed`), note for a step on a
  node. Rows follow playback. `flowSequence` (`src/export/sequence.ts`) builds them for the view and the Mermaid
  export.
- The token label lifts above a node while the token moves along its top edge. It fades near edge ends, so it never
  covers a node title. Both come from `evaluateFlow`, so exports stay frame exact.
  - Between two edge steps at different points of one node, the token moves along the outline (`perimeterPath`).
  - Edge labels hide while the token dot or label passes over them.
- Library cards: read-only canvases that fit the whole diagram, with level of detail, so titles stay legible.
  - Featured stage (`readableViewport`): a diagram that fits at zoom 0.5 shows whole; a larger one crops around its
    node with the most connections.
  - A template too large for a card shows a `cover`: a smaller diagram from its parts, with a flow.
  - The template page opens on the whole diagram with text nodes (`withText`): the system and title show first.
  - The first flow plays on hover and focus.
  - The featured stage and the template cards frame their diagram after the fonts load and after node sizes change.
- First visit, under the featured stage: what Diagrams does (`Features`), then the other templates.
  - Six headline features have a picture from the featured template at page load, so the pictures stay in step with it:
    - first flow steps
    - operations with latency
    - first connection with sensitive data across a trust boundary
    - sequence start (`flowToMermaidSequence`)
  - "Show on the diagram" highlights those connections on the stage, like the Sensitive data view.
  - Other features: one short line each, so none hides in the editor.
  - Section heading one size under the headline; picture first on each card.
- From 1280 px, the first visit puts the agent introduction (with the desktop download) beside the headline. It adds
  about 5 px of height, so the stage still fits.
- `src/library/feature-list.ts` holds feature titles and summaries for the library and README.
  - `node scripts/readme-features.ts` writes them between the README `features` markers.
  - A test fails when the README is out of date.
- First visit: the Order system flow loops in a full-width stage with a Pause button (WCAG 2.2.2), which holds the
  frame. With reduced motion, the stage waits for Play.
- A card preview mounts within one screen height of the visible library. The scroll container is the observer root,
  so the margin works.
  - Previews mount one at each idle moment (`useIdleMount`) and stay mounted. A React Flow mount takes up to about
    100 ms, and drops frames in a scroll.
  - A preview engine runs its frame loop only during playback; otherwise it pauses after one last render
    (`EngineProvider running`).
- Frame loops pause while nobody can see the page (`usePageVisible`): a background tab, or a minimized or hidden
  desktop window.
  - Browsers stop `requestAnimationFrame` in background tabs.
  - The desktop window turns background throttling off, so `render_image` works in a minimized window. The page then
    stays visible to the Page Visibility API.
  - The main process reports `window.visibility` on minimize, restore, hide, show and each page load.
  - A loop restart resets its frame clock, so a flow continues where it stopped.
  - Agent renders use an export stage for each frame, not the frame loop.
- The canvas comes first. Panels open on demand: insert menu on `N` or double-click, properties panel for a selection,
  diagram settings in the top bar.
- Panels dock next to the canvas, so the canvas, its fit and the flow camera get only the free area.
  - Side panels (`SidePanel`: properties, version history, sensitive data) share one width; the flow panel has its own
    height.
  - Handles (`ResizeHandle`, a `separator`) also take arrow keys, Home, End, and Enter or a double-click for the
    default. Settings keep the sizes.
  - Below 768 px, side panels stack above and below the canvas.
- Flow toolbar (`useElementWidth`):
  - Below 1180 px: the view switch, Record and Add the selected node go into a More menu.
  - Below 720 px: the step count and time readout hide.
- Phone (below 640 px): the top bar keeps the name, Present and Export; editing controls go into a More menu, so the
  name stays readable.
- **Level of detail.** The editor, template page and library cards set `data-lod` on the canvas root
  (`LevelOfDetail`): `far` below zoom 0.55, `farther` below 0.3.
  - Hidden: card lines, meters, badges, edge labels, traffic. Dashes stay: templates use them for meaning.
  - Scale: card titles and boundary labels grow 1.35x (`far`) or 1.8x (`farther`). `visibility` and `scale`
    keep node sizes, edge anchors and saved sizes.
  - Read-only canvas: boundary labels drop the detail, and the kind when a name exists, so the name fits.
  - Present, the stage and exports keep full detail, so a flow does not pop between levels. Library cards do not move
    their camera.
- **Minimap.** In the editor for 20 nodes or more; the zoom controls hide it; settings keep that choice.
  Groups show as outlines; text nodes do not show.
- **Go to.** A search in the command menu lists the nodes; a node opens selected, centred in the view.
- **Explore in Present** (`useExplore`, E key).
  - Start: the flow stops; the node with the most connections gets the focus.
  - Camera: frames the focus and its neighbours above the bottom strip; the rest dims.
  - A click on a node or its strip button moves the focus.
  - Esc ends Explore; the flow loads again at its start, paused.
- Metrics, meters, status dots and badges are optional; templates use them only for data, such as a connection pool
  size or a port.
- Cards, shapes and text always draw above boundaries (`ELEMENT_Z`). React Flow puts a child node one step above its
  parent, so without a common base a deeper sibling boundary covers an outer card.
- Runtime tier boundaries (cluster, node pool, Auto Scaling group, application) are solid.
  - They fill with the ground colour and redraw the canvas grid at the same positions.
  - `layerNodes` puts them above other boundaries at render time; the z-index is not stored.
  - A cluster across two zones hides the zone and subnet lines under it.
- A drag on empty canvas pans; Shift plus drag selects; the right mouse button only opens the context menu.
- Nodes move freely in a drag and snap to the 16 px grid (the canvas dots) on drop. A snap in the drag made visible
  jumps.
- Letter shortcuts match the character of the active keyboard layout, or the physical key on layouts without Latin
  letters. The insert key is `N`: `/` needs a modifier on many European layouts.
- Nodes and edges do not use `backdrop-filter`: image capture cannot reproduce it.
- Card and boundary icons keep a minimum size on screen: CSS `scale` from `--dg-zoom`. The transform keeps the node
  size, so edges and handles stay; only a margin moves the title.
  - Each icon is in a `dg-zoom-scope` element (`display: contents`) that takes the zoom on mount (`useZoomScopeRef`).
    `ZoomProperty` writes the zoom on the scopes in 5 % steps, without a React render.
  - Not on the canvas root: a custom property change there restyles the whole canvas.
  - The scope stays when the loaded icon replaces the placeholder.
  - The zoom comes from the camera, so a flow frame depends only on time; the video export shows the same icons.

### Icons

Icon names are Lucide names (`database`) or prefixed set icons: `aws:`, `azure:`, `gcp:`, `k8s:`, `logo:` or
`salesforce:`.

- Sources: AWS Architecture Icons, Azure architecture icons, Google Cloud product icons, Kubernetes icon set, Simple
  Icons (logos), Salesforce Lightning Design System icons. Licences: `THIRD-PARTY-NOTICES.md`.
- `salesforce:` uses `@salesforce-ux/icons` (CC BY-ND 4.0). Simple Icons 16 has no Salesforce brands.
  - Products: Salesforce cloud, Slack, Tableau, MuleSoft, Data Cloud. Platform parts: Apex, Flow, connected app, bot.
    CRM objects: Account to Contract.
  - The licence forbids changed artwork, so the build only optimizes the SVG files. CSS draws the white glyph on a
    rounded square in the icon colour (`.dg-art-tile`, glyph as background image; `tile` from `.slds-icon-standard-*`).
  - The Salesforce cloud glyph has no margin, so it fills 64 % of its square (`glyph`).
  - The Mermaid import matches these objects only by names like "Salesforce account", so a node named "Order" gets no
    Salesforce icon.
  - `pnpm icons salesforce` builds only this set.
- `node scripts/template-icons.mjs` writes about 70 template set icons to `src/canvas/icons/data/templates.json`. A unit
  test fails when the file does not match the templates or the sets.
- `loadSetOfIcon` reads that file before the full set. Library previews load about 45 KB gzip, not 270 KB. The editor
  loads full sets for search.
- `scripts/icons/catalog.mjs` lists curated entries: product name, source image, card form, import aliases, search
  keywords.
- `src/canvas/icons/released-ids.json` holds every icon name that a release can write, and no name leaves it. Diagrams
  keep their icon names, but Lucide renames icons and Simple Icons removes logos. A test fails when a name on the list
  draws no icon: directly, through `ICON_ALIASES`, or as a retired logo from `scripts/icons/kept-logos.json`.
- `pnpm icons` downloads the packages to `node_modules/.cache` and optimizes them with SVGO. It writes one JSON file per
  set to `src/canvas/icons/data`.
- `scripts/icons/sources.ts` holds the download URL, version, website and terms of each set. `pnpm icons` and the
  SBOM read it. For a new AWS or Azure release, change its URL and version there and run `pnpm icons`.
- Google Cloud products without a unique icon use their category icon.
- Set files are separate assets (`?url` imports), fetched on first use, outside the main bundle.
- Cloud icons are `<img>` data URLs with their own colours and gradient ids. The terms forbid changed artwork, so an
  idle flow node fades them with `opacity`, not a colour filter. Logos are single paths in `currentColor`.
- AWS general icons have a dark variant that CSS selects by the base of the canvas theme (`data-base`), or by the app
  theme outside the canvas.
- Boundary kinds use provider group icons: AWS account, region, VPC, subnets; Azure subscription, resource group,
  virtual network; Kubernetes cluster.
- The insert menu searches the sets from two characters and inserts a card with product name, icon and card form.
  `insertResults` ranks nodes and products in one list: full name, name start, name word, keyword. Each search word
  must start a word.
- The Mermaid import gives a card an icon only when its label is an entry alias, alone or with one role word ("Redis
  cache", "Postgres DB"), not "Go to checkout".

## Architecture

```
actions/render/ GitHub Action that renders diagram files and comments on pull requests
electron/       desktop main process: window, app protocol, IPC, diagram files, agent server, deep links, crashes
claude-plugin/  agent skills and the Claude Code plugin manifest, bundled into the main process
report-server/  the server that keeps encrypted problem reports, and its container image
src/
  main.tsx, router.tsx, RootLayout.tsx   start-up, routes, app chrome, route and start-up errors
  agent/        agent tool definitions, handlers, references, placement, compact diagram form
  desktop/      IPC contract and bridge, title bar, agent and handoff dialogs, desktop runtime
  folder/       folder storage on the website, its file watcher worker and the agent folder
  install/      the offer to install the website on a tablet
  sw/           the service worker of the installed website
  model/        zod schema of the diagram format, boundary kinds, protocols, defaults, presets, graph helpers, merge
  store/        doc store, actions, undo history, version history, persistence hook, UI and settings stores
  persistence/  localStorage repository, version store (IndexedDB), serialize, migrations, library actions
  canvas/       React Flow canvas, node and edge components, icon sets and cache, flow overlay
  themes/       colour themes: built-in theme files, theme file format, theme choice, stylesheet, contrast check
  engine/       clock, path sampler, traffic, flow compile/evaluate, camera, engine, React glue
  editor/       editor page, insert menu, properties panel, flow panel and timeline, version history, menus, shortcuts
  export/       export stage, capture, image and video/GIF export dialog
  import/       Mermaid import, trace import
  io/           import dialog (diagram file, Mermaid and trace)
  layout/       ELK layers, group grid and edge router, run in a worker
  library/      library page, live previews and their framing
  releases/     What’s new page from the GitHub releases
  reports/      problem reports: report format, removal rules, encryption, proof of work, report dialogs
  share/        share links and the page that plays them
  player/       presentation page and the player stage that it shares with the web page export
  standalone/   entry of the standalone player that a web page export carries
  templates/    starter diagrams
  components/   shadcn (Base UI) primitives in ui/
  lib/          small shared helpers: errors, queues, idle mount, reduced motion
  new-version/  the reload of a website tab after a deploy removed the files of its build
  styles/       canvas CSS and the colour variables of the default themes
e2e/            Playwright tests for the website, and for the desktop app in e2e/desktop
scripts/        icon catalog and build (icons/), app icon, README image, desktop dev runner, third-party licence and release notes plugins, release signing
build/          app icon sources and renders
```

### Data model

A `Diagram` holds nodes (`card`, `shape`, `text`, `group`), edges (`flow`), flows and the diagram settings. The
settings (`theme`) hold the font pair, the background, snap and the colour and routing switches. The settings hold no
colours, because the colour theme belongs to the viewer (see "Themes").

- Web: `dg:diagram:<id>` per diagram, plus `dg:index`.
- Desktop: `Documents/Diagrams/<id>.diagram.json`. A folder on the website uses the same file names.
- Theme files of the user: `themes/<name>.theme.json` in the diagrams folder (see "Themes").
- `rev` detects edits from another tab or program.
- `repository()` returns the store of the build; callers do not know which.

The editor view (pan and zoom) is not in a diagram. A pan or zoom thus does not save the diagram, and a diagram file
in git does not change when a person only looks at it.

- Each device keeps the last view of each diagram by diagram id, in `localStorage` (`dg:views`,
  `src/store/device-views.ts`). The desktop app uses the `localStorage` of its renderer.
- The store keeps the views of at most 500 diagrams. A delete removes the view of the diagram, and a copy gets the
  view of the original.
- A diagram without a view on the device opens fitted to the screen.
- Formats before 22 stored `viewport`. The first open of such a diagram on a device takes it as the view of the
  device (`legacyView`). Imports, the website handoff and share links of these formats do the same.

A `Flow` is an ordered list of steps (node, edge or the whole flow; caption, duration, camera mode). It can also have
paths and keyframe tracks (camera, opacity, traffic). The app computes the timeline from the steps and never stores it.

### Themes

A colour theme is a setting of the viewer. A diagram has no colours, so each viewer sees it in their own theme, and an
export uses the theme of the person who exports.

- A theme (`src/themes/schema.ts`) has a `base` (`dark` or `light`) and colours for the app, the canvas and the desktop
  window. A colour that a theme does not give comes from the base rules in `src/index.css` and
  `src/styles/canvas.css`, because the theme rules (`src/themes/stylesheet.ts`) only replace variables.
- The stylesheet accepts only hex colours and numbers, so a theme file cannot add other CSS.
- The keys of a theme file name the part that they colour, for example `popup` and `focus-ring`. `src/themes/tokens.ts`
  maps each key to its CSS variable. Thus the CSS keeps the shadcn names and the `--dg-*` names, and a key can change
  without a change to the CSS.
- A key that a release read stays valid. `THEME_KEY_ALIASES` gives the key of each earlier name, so a file with
  earlier names keeps its colours and shows no unknown keys. When a file has a key and its earlier name, the key wins.
- `src/themes/released-keys.json` holds every key that a release can read, and no key leaves it. A test fails when a
  key on the list does not read, directly or through an alias.
- The theme files of the user are in `themes/` of the diagrams folder. The desktop app and the website with an open
  folder read the same files. A browser without a folder keeps imported files in `localStorage`.
- `public/theme.schema.json` is the JSON Schema of a theme file, for text editors. `src/themes/schema.test.ts` writes
  it from the zod schema. It marks each earlier name as `deprecated`, so that an editor accepts old files. A copy of a
  theme (`fullThemeFile`) names this schema in `$schema` and holds every colour under the current keys, also the
  colours from the base.
- The app reads at most 200 theme files from a folder, each at most 256 KiB.
- `public/theme-boot.js` applies the last theme before the app script loads, so the first frame has its colours.
- The desktop window takes its button, border and background colours from the theme and keeps them for the next start.
  macOS draws its own window buttons.
- `src/styles/contrast.browser.test.ts` checks the colour pairs of each built-in theme. The app does the same check on
  each theme file of the user and shows the pairs below their contrast by their keys.

### Parallel steps and paths

One flow shows fan-out and failure branches; there is no second kind of flow.

- **Parallel targets.** A step has a main `target` and optional `parallel` targets. `compileFlow` gives each segment
  one `Lane` per target that exists. An edge lane goes backward when the previous step left a token on its target and
  none on its source. Segment fields repeat the first lane, so code for one token still works.
- `evaluateFlow` returns the main token and one `ParallelToken` per other lane. A node lane enters from the previous
  edge lane that ends on its node and goes around its outline like the main token. Parallel tokens copy the token
  element, in their edge protocol colours. The camera frames all lanes.
- **Overview steps.** Target: the whole flow (`kind: 'flow'`). Introduction first, Conclusion last, Overview between.
  No lanes, so no token moves; `evaluateFlow` marks the whole path active and the camera frames it (`pathRect`).
  Recording adds steps before a Conclusion and continues from the last step that moves the token. The sequence view
  and Mermaid sequence omit them (no message).
- **Step numbers.** `stepNumbers` numbers the previous, current and next step (`StepNumbers`). Position: top-left of a
  node, middle of an edge. Numbers follow the engine caption, so videos show them. Walkthrough tools default to the
  current and adjacent steps, so busy diagrams stay clear.
- **Timeline.** Each step block ends in a handle (`separator`; arrow keys or drag). A time change moves all later
  steps; with Alt the next step takes the difference, so later steps keep their start.
- In record mode, Shift-click adds a node to the last node step. Its edge from the same source joins the last edge
  step.
- A click after a parallel step also moves the other tokens (`joinEdges`), so the replies to a fan-out arrive
  together. Each token node off the route with an edge to the first route node adds that edge to the first edge step.
  Agent steps with `connect` do the same.
- **Lane delays.** `delayMs` on a step (main target) or on a parallel target makes its token wait, so replies can
  arrive one after the other. Each lane moves for the step duration (`laneWindow`). The segment ends when the last
  lane arrives, so the next step and the side paths wait for the slowest one.
- A waiting edge token goes over its start node like a node step, and the node is active. Its edge is active from
  the time that the token moves. An early token rests at its edge end until the segment ends. The sequence and Mermaid
  show the lanes in the order that they arrive.
- Parallel candidates (switches in step properties): other edges from or to the same node in the token direction, or
  nodes that the previous step's parallel edges reach. The direction comes from `edgeTravel`, as in `compileFlow`.
- Log lines, the caption and the sequence name all lanes: `Kafka → Enricher, Fraud scoring`, or
  `Enricher, Fraud scoring → Warehouse` when the lanes end on one node.
- **Paths.** Optional `paths`, for example "Card declined". A path starts after a main step (`fromStep`) and replaces
  the later main steps with its own. It then ends the flow or rejoins a later main step (`rejoinStep`). `pathSteps`
  gives its steps. `compileFlow` takes one path, so the main track stays one line.
- The viewer selects the path: flow panel, Present, web page export, video export, `render_image` and `--path` (CLI).
- No path starts from another path. `removeStep` moves a path start to the previous main step, or removes the path
  when none exists. It moves a rejoin to the next main step.
- **Side paths.** A path with `concurrent` starts when its `fromStep` ends. Its steps play at their own pace, at the
  same time as the later main steps. It does not rejoin, and it always plays, so the path pickers do not show it.
- `compileFlow` gives each side path a track in `Timeline.sides`. `segments` stays the main track, so code that reads
  the main steps by index does not change.
- Each frame stays a function of time. `evaluateFlow` adds one token for each lane of a running side step.
  `sideView` puts the fork step before the side steps, so the side tokens use the same token code.
- The camera follows `cameraTimeline`: the main segments, cut where a side step starts or ends, with the side lanes
  added. A flow without side paths keeps its camera.
- Step navigation and "Step N of total" use the main track. The log, the sequence, the caption and the step numbers
  show a side step as `N.k`, after main step N.
- Recording and agent `connect` start at the token with the shortest route to the next node (`nearestToken`). After
  a fan-out, the main steps can thus continue from the branch that replies.
- Mermaid export: a parallel step is `par`, a branch point is `alt`, or a nested `alt` inside a main section. The
  first section has the main steps up to the furthest rejoin; each path section has its steps and the main steps from
  its rejoin. The start of a side path is a `par` block: the later main steps, then the side steps.

### Change the diagram format

Every format that a release wrote must open with no loss, until a new major version.

- Each diagram stores its format in `version`; this build writes `DIAGRAM_VERSION`.
- `src/persistence/migrations.ts` migrates older data (one step per version) before the schema parses it. All inputs use
  it: browser storage, diagram files, imports, website handoff, version history, pasted nodes (the clipboard carries
  the `version` of the source app).
- A diagram keeps its format until the app saves a change, so older apps elsewhere can still open it.
- A diagram file starts with `$schema`, the address of the JSON Schema of its format (`public/schemas/diagram-v<N>.json`
  on the website). Text editors use it to check and complete the files that people write by hand. The app writes the
  address of the current format, or an address of the user. Browser storage keeps only an address of the user, and
  share links keep none.
- Data without `version` is format 1. If it has a field of a later format, such as `$schema` or theme `routeAround`,
  the app asks for `version`, because the migration from format 1 can change its values.

A format on `main` can reach a browser: the preview website deploys from `main`. Every `diagramSchema` change needs a
new version, also for an optional field or enum value:

1. Raise `DIAGRAM_VERSION` and add `toVersion<N>` to `MIGRATIONS`. The step fills new fields with defaults, maps
   changed values and removes old fields. It must not fail on data that already has the change.
2. Keep each stored value. If the step must remove or change a value, add its path to `REWRITTEN_FIELDS`.
3. Test the step in `src/persistence/serialize.test.ts`. Add the version to "Format versions" below.
4. Run `node scripts/format-sample.mjs`. It writes only the files that do not exist, in `src/persistence/formats`:
   - `v<N>.schema.json`: the JSON Schema.
   - `v<N>.json`: the Order system and Checkout flow templates; from format 12 also Event pipeline.
   - `v<N>.fields.json`: copies of these templates that hold each property, enum value, boolean value and union
     branch of the schema. `scripts/format-fields.ts` makes them, and the schema of the format accepts each copy.
5. Run `pnpm test`. `src/persistence/formats.test.ts` writes `public/schemas/diagram-v<N>.json`. Files of format N name
   this schema, so it stays, also after a new major version.

`src/persistence/release-formats.ts` holds the rules of the releases:

- `RELEASE_MAJOR`: the major version of the next release.
- `OLDEST_FORMAT`: the oldest format that the app opens. Each release of `RELEASE_MAJOR` wrote it or a newer one.
- `PREVIEW_FORMATS`: the formats that only builds of `main` wrote (9 to 15). They need no field sample. Alpha and beta
  tags are not releases.

The tests and checks fail when:

- the schema differs from the current version file, or a schema in `public/schemas` differs from the version file of
  its format (`src/persistence/formats.test.ts`).
- a sample of a format from `OLDEST_FORMAT` does not open, or loses or changes a value outside `REWRITTEN_FIELDS`.
  The test opens, imports and saves each sample, and pastes its nodes. Pasted nodes also have a test in
  `src/editor/clipboard.test.ts`.
- the samples of a format that a release can write do not fill its schema (`scripts/format-fields.test.ts`).
- a change edits or deletes a sample or a schema in `public/schemas` on `main` (`scripts/release-formats.ts --base`, in
  the CI job "Release formats"). Add a new file for a new format or container.
- a release of `RELEASE_MAJOR` wrote a format older than `OLDEST_FORMAT` (`scripts/release-formats.ts`). CI,
  `pnpm release:tag` and the Release workflow do this check. The Release workflow also runs the sample tests.

A container of a diagram has its own samples:

- Share links: `src/share/samples`, one sample for each prefix.
- Images that hold a diagram: `src/export/samples/v<N>.png` and `v<N>.svg`. Each holds the first diagram of
  `v<N>.fields.json`.
- Backups: `src/persistence/backups/v<N>.zip`, a zip file of diagram files. It holds the diagrams of
  `v<N>.fields.json`.

To drop old formats, start a new major version. Raise `RELEASE_MAJOR` and `OLDEST_FORMAT`, and remove the migration
steps and samples of the old formats. The next release is then `v<RELEASE_MAJOR>.0.0`.

- `node scripts/format-sample.mjs <git ref>` writes the files of an earlier release, in a repository worktree with the
  same `node_modules`.
- Format 6 and 7 samples come from v0.1.2 and v0.1.3. The field samples of formats 6, 7 and 8 come from v0.1.2,
  v0.1.3 and v0.1.4. Formats 1 to 5 are older than the first release; only `serialize.test.ts` tests them.

An older app refuses a newer format and asks the user to update, because its next save would drop unknown fields.

#### Format versions

The change of each format, with the migration value in parentheses:

- 2: `form` on cards, not `variant` (`form` from the icon).
- 3: default font pair `geist` renamed `atkinson`.
- 4: `event`, `latencyMs`, `level` on flow steps, for log lines.
- 5: `kind`, `detail`, `color` on groups; theme `boundaryColors`.
- 6: default font pair `host` (Host Grotesk, Fragment Mono) (`atkinson` to `host`); `protocol` on edges; theme
  `protocolColors`.
- 7: `request` and `response` bodies on edges; `bodies` on flows (on).
- 8: `color` on cards and shapes, not `accent` (never drawn).
- 9: `details` (description, owner, links) on cards, shapes, groups.
- 10 to 13, optional: `pinned` on node data (10); `opens` (another diagram id) on cards and groups (11); `parallel`
  targets on flow steps and `paths` on flows (12); `sensitive` (`personal` or `secret`) on body fields (13).
- 14: `cameraStyle` (`frame`, `follow`, `still`) and `cameraMotion` (`gentle`, `quick`, `slow`) on flows (`follow`,
  `gentle`).
- 15: overview steps (`target` of kind `flow`, empty id); `stepNumbers` on flows (off).
- 16: theme `routeAround`, default off (off); optional hand-drawn edge `bends`.
- 17, optional: `noReply` on edges; `concurrent` on paths (side paths).
- 18, optional: `delayMs` on flow steps and on their `parallel` targets.
- 19: theme has no `mode` (the migration deletes the value; the colour theme of each viewer colours the canvas).
- 20: `captionStyle` on flows (`bottom`), optional on flow steps.
- 21, optional: `$schema` (the address of the JSON Schema of a diagram file).
- 22: no `viewport` (the migration deletes the value; each device keeps its own view, see "Data model").

### Request and response bodies

An edge can carry a `request` body (what the source sends) and a `response` body (what comes back). Rules:
`src/model/payload.ts`.

- A body is a flat list of fields. The path shows nesting with dots and array items with `[]` (`customer.email`,
  `items[].sku`; `[]` first for an array body). A name cannot hold a dot or `[]`. A list fits the 288 px properties
  panel, keeps the key order and gives each field an id for undo.
- Example values are text; the type sets the JSON value in the example body. The editor keeps the typed text, also an
  incomplete number. Defaults: `"string"`, `0`, `true`, `null`; one array item.
- Edit as JSON reads fields, types and examples from a pasted body. Array items share their fields; a key in only some
  items is optional. A field with the same path keeps its id and description.
- `fieldIssues` reports paths that the body cannot hold (a field inside a string), for the panel and agent calls.
- Edge labels show `{n}` for request fields and `→ {n}` for response fields, so a reader sees a body without a table
  on the canvas.
- In playback, the log line of an edge step shows the request body as compact JSON, or the response body when the
  token goes back (`reversed` in the timeline). The flow setting `bodies` turns this off.
- An edge with `noReply` (for example an event) never takes a token back: `edgeTravel` does not reverse it, and
  `findEdgePath` with `token` does not go back along it. So the flow never shows its response body. The editor hides
  the response fields, but the stored body stays.
- The strip and the log table read the body from the edge at render. The timeline and `evaluateFlow` do not change,
  so a video export shows the same text.
- The strip truncates the body and hides it on narrow frames, like the event text.

### Sensitive data

A body field can carry a mark, `personal` or `secret` (`sensitive`). For a threat model, the diagram shows where such
data goes and which trust boundaries it crosses.

- `dataCrossings` (`src/model/threats.ts`) lists each edge with a marked body field and the trust boundaries around
  only one of its ends.
- Trust boundaries: the tiers scope, network, subnet and security (`TRUST_TIERS`), for example an account, VPC, subnet
  or trust boundary. Regions, zones, clusters and custom groups do not separate trust and do not count.
- An edge with a client or external card at one end crosses "the edge of the system" when no trust boundary is
  between its ends. So a diagram without boundaries also shows data that leaves the system.
- The Sensitive data button in the top bar turns on an editor canvas view, not a diagram setting. The canvas gets the
  crossings through `CanvasMode.threats`, because edge labels render in a portal outside the edge.
- Marked edges take the warning colour (personal) or the error colour (secret); other edges dim. A trust boundary
  crossing gets a thicker line and a filled label chip.
- A panel docked on the left lists the marked edges, crossings first; a click selects one. It takes canvas width, so
  it never covers a node. The edge properties show its fields and boundaries.
- A pasted JSON example keeps the mark and description of a field with the same path.
- Agents set `sensitive`; `get_diagram` with full detail returns `dataCrossings`. The `threat-model` skill marks fields
  and checks each crossing with STRIDE; the app does not judge threats.

### Trace import

A trace becomes a flow (`src/import/trace.ts`, `trace-flow.ts`, `trace-apply.ts`) with its real operations, latencies
and statuses. The import dialog makes a new diagram from it. The flow panel and `import_trace` with a `diagramId` add
the flow to a diagram.

- Formats: OTLP JSON (`resourceSpans`, Tempo `batches`, Jaeger v3 API `result`), Jaeger UI and API JSON, Zipkin v2. A
  shared Zipkin span has the id of its client span, so the importer gives its server half a new id below the client
  half. Of several traces, the one with the most spans imports.
- `walkTrace` turns spans into calls between peers: services, databases (`db.system`), topics (`messaging.system`),
  peer services and outside hosts. Spans inside one service add no steps. A client span above a span of another
  service calls that service: protocol from the client, operation and status from the server.
- A call is a request step, its nested calls and a response step on the same edge. The token comes back before the
  next call. A message goes to its topic and back. Consumers run after the other calls of the root span, so response
  steps keep their direction.
- Equal calls in a row with the same outcome merge into one step (`SELECT products ×3`), from first start to last end.
  A retry with another status stays a separate step (part of the story).
- A peer uses a diagram card with an equal `matchKey` (`order-service`, `orderservice` and `Orders` give `order`).
  Order: a card of the peer's form, a card line (the namespace of a database), the product icon. A database never
  matches a service card by namespace, because `orders` names both.
- New cards and edges go next to their neighbours (agent placement). The import is one undo step.
- Step durations keep the defaults, so the flow stays readable; the real time goes in the latency column.

### Animation engine

- `path-sampler` turns the SVG path data from React Flow into an arc-length table: a point is one array lookup.
- Each edge registers its table and particles with its canvas engine.
- One `requestAnimationFrame` loop advances the ambient clock (traffic) and the playback clock (active flow). It
  writes particle positions (SVG attributes) and flow state (`data-flow` attributes) without React.
- A frame writes the flow state of nodes, edges and labels only when the step, spotlight or an emphasis value changes
  (`flowStateKey`).
- Edge labels under the token hide. Live play reads the token and label boxes before the DOM writes, so the browser
  computes style and layout once per frame. Labels lag one frame.
- Exports read after the writes, for exact frames.
- A still flow rereads the boxes in an idle frame: once after a token move, then every 100 ms while the token shows.
  Labels can change size after a camera cut or a font load.
- The React Flow viewport has no `will-change: transform`; it slows pinch zoom.
- `usePlaybackState` returns a new snapshot for each change, because the React Compiler memoizes JSX on value
  identity.
- `evaluateFlow(timeline, t, geometry, view)` is pure: token position, node and edge state, caption and camera depend
  only on `t`. Seek and export use it.
- The playback speed (`PLAYBACK_RATES`, 0.5× to 2×) multiplies the elapsed time of the playback clock. The diagram
  does not store it, and an export sets the time of each frame itself, so the speed has no effect on an export.
- A flow chooses its camera (`cameraStyle`): `follow` (default, rides along with the request), `frame` (a calm
  explainer) or `still` (a fixed overview for a slide).
- `follow` (`src/engine/flow/follow-camera.ts`, also the camera of format 13 and earlier) takes a weighted mean of step
  targets. The window around `t` is 1 s for position and 1.6 s for zoom. The camera moves before a step, without
  jumps. A step zooms in at most 1.35× over the step before.
- The frame camera does not follow the token. `stepFrames` (`src/engine/flow/framing.ts`) gives each step one frame,
  in step order:
  - A follow step (Auto in the step properties) holds the overview while the whole diagram is legible: overview zoom
    ≥ 0.7 × the median step zoom. Step zoom is the reading zoom. On views narrower than 1000 px it can fall to 0.7 ×
    the reading zoom.
  - Otherwise the frame keeps its zoom while the step fits at 0.7–1.25 × the step zoom. It moves only when step nodes
    leave the safe area (12 % of the view at each side). Then it moves as little as possible, to include the step and
    as many next steps as fit, so the camera makes a few large moves, not one per step.
  - An edge whose ends do not fit at a legible zoom gets the frame of the node that the token goes to.
  - A frame shows a text node whole or not at all; if no move can, it zooms out, not below the legible zoom.
  - Fit (Frame) centres on the step at the step zoom. Hold keeps the previous frame.
- `framedCameraAt` moves into each step frame around the step start, over the flow's `cameraMotion` span (frame camera
  only): gentle (1 s, sine ease), quick (550 ms, cubic ease) or slow (1.6 s, sine ease). The spans do not overlap. A
  move at the same zoom is a straight pan; a zoom change uses `interpolateZoom`.
- With `prefers-reduced-motion`, the camera cuts to each step frame. The canvas fades to 15 % and back in 360 ms
  around each cut (`viewOpacity`, `--dg-view-opacity`). Present does not start on its own. Exports always use full
  motion.
- Present counts its top bar and the caption space as insets, so no frame puts the diagram title under the top bar.
- A callout card has a fixed text size and follows the camera. `placeCallout` (`src/engine/callout.ts`) tries the
  sides of the node or edge in a fixed order, at three distances, inside the free view. When no place is free, it
  ignores other edges, then other nodes and labels, then the ends of the edge and the other cards. It never covers the
  nodes and edges of the steps that play.
- The card place depends only on the viewport, the steps at the time and the card size, so a video export shows the
  same place as Present. The engine writes it to the DOM in each frame, outside React.
- In the editor, the preview and Present, play and seek glide from the current viewport to the flow camera in 700 ms
  of wall time. This glide is outside `evaluateFlow` and the export. In the editor the camera centres in the area free
  of panels.

### Layout

`layoutDiagram` (`src/layout/diagram-layout.ts`) sends nodes, sizes and edges to `layout.worker.ts`, which runs
`computeLayout` (`engine.ts`). ELK runs in a nested worker, because `elk.bundled.js` has no in-thread fallback in a web
worker.

`computeLayout` first runs ELK layered with `INCLUDE_CHILDREN` (`hierarchy.ts`):

- Groups get the root spacing options, because ELK reads spacing from the parent graph.
- The layer gap fits the longest edge label (120 to 280 px), so labels do not cover nodes.
- A group is at least as wide as its label.
- Edge labels are not ELK labels: label dummy nodes made the diagram too wide.

One layering for all groups suits flows, but turns a chain or hub of many groups into a diagonal staircase. ELK
compaction does not work with `INCLUDE_CHILDREN`. For each level with two or more groups, `arrange.ts` lays out each
container alone, deepest first, and compares the ELK layers with a grid:

- Grid: a band of sources (a gateway), then boxes in a grid of the target aspect; cells swap while the score improves.
- Score: real edge lengths inside groups, costs for edges against or across the layout direction and for
  crossings, and the extent.
- The grid wins only below 85 % of the layer cost. If no level uses a grid, the ELK result stays.

Pinned nodes keep their places in all layouts (`keepPinned` in `src/layout/pinned.ts`, at the end of `layoutDiagram`).
ELK layered has no fixed positions, so:

1. The result moves by the median offset of the pinned nodes.
2. Pinned nodes and the contents of pinned groups go back.
3. From the deepest group up, other nodes move the shorter way clear of pinned nodes and each other. A group with
   a pinned node stays and grows around it.
4. An edge keeps its new route if both nodes moved equally, its old route if both are pinned, else the
   facing-sides path.

The editor shows a pin mark; exports and the player do not.

ELK routes only the graphs that it lays out, so `router.ts` routes grid layouts. It uses a sparse orthogonal grid:
lines at a clearance from each node, node centres, and gap middles.

- A* search routes each edge, nearest first, with costs for length, bends and segments of earlier routes.
- A group blocks all routes except those with an end inside it.
- Then parallel segments that overlap move apart, in the order with the fewest crossings, as far as nearby nodes
  allow.

Both kinds of routes go in `edge.data.route` (canvas coordinates). Edges with automatic sides and a `smooth` or `step`
path follow their route while its ends touch their nodes (`routeFits`), else the facing-sides path. No action has to
clear routes. Agent placement snaps a new block's origin, not each node, to the grid, so its routes stay valid.

### Layout styles

`layout_diagram` takes a `layout` (`LAYOUT_STYLES` in `src/layout/types.ts`). Tidy up and Mermaid import use `flow`.
The `direction` of a layout is `right`, `down`, `left` or `up`, in lowercase as the edge sides. A direction tells where
the edges go, so it uses `down` and `up`, not the side names `bottom` and `top`. Only `ELK_DIRECTIONS` changes it to
the ELK value. The tools reject an uppercase ELK value with an error that names the lowercase value.

| Style             | Use                                                        | Engine                                       |
| ----------------- | ---------------------------------------------------------- | -------------------------------------------- |
| `flow`            | Request paths and layered architectures                    | ELK `layered`, as in the section above       |
| `tree`            | A hierarchy from one root                                  | ELK `mrtree`                                 |
| `hub`             | One central node, such as an event bus or a gateway        | ELK `radial`                                 |
| `network`         | A mesh with many connections and no main direction         | ELK `sporeOverlap` over `stress`             |
| `grid`            | An inventory with few connections                          | ELK `rectpacking`, with the aspect ratio 1.6 |
| `lanes`           | Swimlanes: one top-level group for each team or tier       | Own (`src/layout/lanes.ts`)                  |
| `graphviz-layers` | Layers along the direction, as in `flow`                   | Graphviz 16 `dot` (`src/layout/graphviz.ts`) |
| `graphviz-spring` | A network in which all edges have almost the same length   | Graphviz 16 `neato`                          |
| `graphviz-force`  | A network in which the nodes push apart and the edges pull | Graphviz 16 `fdp`                            |
| `graphviz-circle` | Nodes on a circle, for rings and cycles                    | Graphviz 16 `circo`                          |
| `graphviz-radial` | Rings around the `center` node                             | Graphviz 16 `twopi`                          |
| `graphviz-packed` | Boxes in tight rows                                        | Graphviz 16 `osage`                          |

- Only ELK `layered` lays out nested groups in one run. The other styles, except `lanes`, use the recursion of
  `arrangeLevels` and place each level with `placeLevel` (`src/layout/styles.ts`). `flow` and `lanes` align nodes
  across groups.
- `router.ts` routes the edges of all styles except `flow`.
- ELK `radial` accepts only a tree with edges away from the root. Without it, ELK throws, overflows the stack, or
  overlaps nodes. `hubTree` gives ELK a breadth-first tree from the hub. The hub is the node in `center`, or else the
  box with the most links. A box that no link reaches gets a link from the hub. `graphviz-radial` uses the same hub as its
  root.
- `stress` took about 4 s for 150 cards in a test. So a level with more than 80 boxes gets `grid` instead of `network`.
- `lanes` uses a `flow` layout for the inside of each box. Then each top-level group becomes a lane, in the order of the
  diagram, with the same length for all lanes. Each box in a lane gets a column from the longest path in the edges
  (`laneColumns`); the columns are the same in all lanes. Top-level nodes outside every group get a band before the
  first lane. With `right` or `left` the lanes are rows; with `down` or `up` they are columns.
- Graphviz comes from `@hpcc-js/wasm-graphviz`, with the WebAssembly module inline. Each level is a flat graph with
  fixed node sizes in points; `neato` and `fdp` get `start=1` for the same result each time.
- The name of a Graphviz style tells the shape of the result, because many users do not know the engine names. Only
  `GRAPHVIZ_STYLE_ENGINES` (`src/layout/types.ts`) changes a style to its engine. The tools reject an engine name, such
  as `circo`, with an error that names the style.
- The desktop renderer allows only `script-src 'self'`, and Chromium compiles WebAssembly only with
  `'wasm-unsafe-eval'`. So in the desktop app the layout worker does not run Graphviz. It sends each DOT text to its
  page, and the page sends it to the main process (`layout.graphviz`, `electron/graphviz.ts`), where Node runs Graphviz.
  The website has no such policy; its worker loads the Graphviz chunk (about 820 kB) only for a Graphviz layout.
- Graphviz is EPL-2.0, so `third-party-licenses.txt` and `third-party-licenses.main.txt` list it with the licence text.
- The style and the direction are parameters of the request. The diagram does not store them.
- Rejected engines: ELK `force` gave worse results than `stress`; dagre repeats `layered` and has open bugs with
  nested groups; cytoscape fCoSE is not deterministic; WebCola has no maintenance; MSAGL and libavoid failed earlier
  (see "Stack and why").

### Routing on the canvas

The setting "Route connections around nodes" (`theme.routeAround`) makes the canvas route `smooth` and `step` edges
(`EdgeRouter` in `src/canvas/edges/routing.ts`) in the editor, Present, previews and exports. It ignores layout
routes. Fixed sides stay fixed.

- Off by default and for diagrams before version 16, so diagrams and templates keep their arranged routes.
- Runs when a node, its size, a parent or a routed edge changes, not on pan or zoom.
- During a drag: once per animation frame, only edges of nodes that move, and edges whose route comes within
  24 px of them. All edges after the drop.
- Each edge reads its route from `RouteStore` with `useSyncExternalStore`. An unchanged route keeps its array, so a
  drag renders only edges with changed routes.
- Manual routes (setting on): a selected `smooth` or `step` edge shows a handle on each segment that touches no node.
  A drag moves the segment across its direction (to the grid when snap is on).
  - The corners go in `bends`, and the router leaves the edge out.
  - The ends attach at right angles to the node sides that face the first and last corner (`manualRoute`), so the
    route follows its nodes when they move.
  - When both ends move equally (a drag of both or their group, an arrow-key nudge), the corners move too
    (`followBends`).
  - Tidy up and agent layouts keep the corners only when the ends stayed or moved together. Reset route in the
    properties panel removes them.
  - Setting off: the canvas keeps the corners but does not draw them.

### Portals

Edge labels, ports and the flow token render through `EdgeLabelPortal` and `ViewportLayerPortal`. React Flow's
`EdgeLabelRenderer` and `ViewportPortal` run `querySelector` in a store selector per labelled edge on each pan and zoom
frame.

### Problems

Failures go through `src/store/problem-store.ts`: `reportError` shows a toast with "More details", and `showProblem`
opens the one problem dialog with the details to copy into a bug report. A problem shown with a key, such as the agent
server state, changes or closes when its source calls `updateProblem`. Each shown problem, each route error and each
uncaught error also goes into the recent problems of the session, in memory only (`src/reports/recent-problems.ts`).

### Problem reports

A problem report leaves the device only when the user reads it and sends it or saves it. The design follows the debug
logs of Signal Desktop and the problem reports of the Mullvad VPN app: no automatic upload, removal of private values,
and a preview of the exact text.

- The report is JSON from approved fields (`src/reports/report.ts`). The dialog shows this text, and the app sends
  this text. Thus a new field is visible in the preview before it can leave the device.
- `src/reports/redact.ts` first removes the values that the app knows: the texts of the open diagram, the texts of the
  diagram that was open at the problem, and the names of the diagrams. On the desktop, it also removes the home
  folder, the diagrams and user data folders, the user name, the host name, the agent token and the pending handoff
  codes. Then rules remove web and file addresses, paths,
  email addresses, network addresses, ids and long tokens. `src/reports/build.test.ts` puts a marker into each kind of
  value and fails when the report text still holds it.
- A stack frame keeps only the function name, the file name, the line and the column. A V8 stack gives frames only
  from its `at` lines, because a message line can have the form of a Gecko frame.
- The app encrypts each report on the device with age (`age-encryption`) to the public keys of the build. Thus the
  report server and its storage hold only ciphertext, and a leaked bucket shows no report. The file holds `DGREPORT`,
  a version byte, the length of the JSON, the JSON, and the crash dump with gzip (`src/reports/bundle.ts`). Most bytes
  of a minidump are zero: a 35 MB dump of the main process on Windows becomes about 0.2 MB.
- The website sends from the page. Its `connect-src` gets the origin of the report server only in a build with one.
  The desktop app sends from the main process with `net.fetch`, so the renderer policy stays `'self'`.
- A build without `DIAGRAMS_REPORT_URL` shows no "Send report", and a build without keys can only copy the text. The
  release and preview app workflows set both from their GitHub environment, `release` or `preview`. Thus a fork never
  sends to the report server of this repository, and preview builds send to the preview report server.
- The sent list keeps the delete token of each sent report: in `localStorage` (`dg:sent-reports`) on the website, and
  in `reports/sent.json` of the user data folder on the desktop. Thus the user can delete a report before the server
  deletes it.

#### Crashes of the desktop app

- The main process starts the Electron crash reporter with `uploadToServer: false`. Crashpad writes minidumps to
  `Crashpad` in the user data folder, and nothing leaves the computer.
- The main process records `render-process-gone` and `child-process-gone` with an abnormal reason in
  `reports/crashes.json`. A dump within 60 seconds of an event belongs to that event.
- A crash of the main process gives no event. Thus `reports/session.json` exists while the app runs. At the next
  start, a dump from a session that did not end, and that no event explains, is a crash of the main process. An event
  of a later session cannot take that dump, because the GPU process can stop within 60 seconds of the next start.
- Each new crash gets its own notice, so a later crash cannot replace the notice of an earlier one. When a list has
  more than one new crash, the notice is about the main process crash, because that crash closed the app.
- The app keeps the newest 5 dumps for 7 days and the newest 20 events for 30 days. A dump can be several megabytes.
- `electron/reports/minidump.ts` reads only the exception and the module and offset of the crash. The problem reports
  dialog shows them, and "Show the file" opens the dump for the own tools of the user.
- A dump holds memory of the app, so it can hold diagram text. Thus a dump goes with a report only when the user turns
  on the switch, which says so. The removal rules cannot change a dump.
- After a crash of the window, the main process loads the window again, at most once a minute. The app then tells the
  user once about the crash.

#### Report server

`report-server/` is a Hono app for Node.js. [BUILD.md](BUILD.md#report-server-image) describes its image, the proxy
settings for the client address, and its tests in CI.

- An S3-compatible bucket alone cannot take reports from the public: the app would need bucket credentials, which it
  cannot keep secret, and a bucket has no rate limits. The server keeps the credentials and the limits.
- Storage is a folder or an S3-compatible bucket (`aws4fetch` signs the requests). The server deletes reports after
  `RETENTION_DAYS` itself, every hour, because some bucket services have no lifecycle rules.
- The limits are in memory: reports and challenges per hour for each client address (an IPv6 /64 network counts as one
  address), a daily count and size, 64 KB without a dump and 16 MB with one, and the age header. The server logs no
  body and no address.
- The receipt holds a random delete token. The server keeps only its SHA-256 hash.
- CORS accepts only the origins in `ALLOWED_ORIGINS`. A request without an `Origin` header, from the desktop main
  process, passes, because a browser always sends the header on these requests. `Origin: null` fails.
- Proof of work slows down floods of reports. `POW_PROVIDER` is `none` (the default), `altcha` (PBKDF2, signed with
  `POW_SECRET`) or `cap` (Cap format 1, SHA-256). Each challenge is for a size class, and each proof works once. These
  two are maintained, open and self-hosted, and they track no behaviour. mCaptcha has no maintained release.
- Cap format 2 uses HashWX in WebAssembly, and the website policy has no `wasm-unsafe-eval`. Thus the server issues
  only format 1, and its bundle replaces the HashWX module of `capjs-core` (LGPL-3.0 WebAssembly) with
  `report-server/src/no-hashwx.ts`.
- The browser solves in a worker. The main process solves Cap in slices of 12 ms, so that it stays responsive and the
  user can cancel.

`scripts/open-report.ts` decrypts report files with an age identity file and writes `report.json` and `crash.dmp`. It
treats each file as untrusted: it limits the size of the file and of the decompressed dump, writes fixed names,
overwrites nothing and prints no control characters. `minidump-stackwalk` from rust-minidump, with the Electron
symbols of the release, gives the stack of a dump.

### Undo

History stores immutable document snapshots (immer shares unchanged parts).

- Discrete actions record before they change state.
- Drags and resizes record one step per gesture, only if a node moved.
- Edits with the same key within 500 ms merge into one step.
- History never records selection and measurement changes.

### Version history

Versions keep saved states of each diagram across sessions; undo ends with the tab.

- Storage: IndexedDB (`src/persistence/version-store.ts`) in the browser and desktop app. It has more room than
  the 5 MB of `localStorage`, and keeps diagram files small with clean git diffs.
- A version: gzip-compressed diagram JSON plus a record with author, time and summary.
- Each diagram keeps its newest 200 versions; a diagram delete deletes them.
- `src/store/versions.ts` records a version after each editor save, also when the storage write fails. Saves that
  change only measured sizes make no version.
- User edits join the newest version for five minutes after its first edit, so the list stays short.
- Agent calls and restores make their own versions. They change and save inside `asVersionAuthor`, which names the
  author and the tool title or the restored time. All other saves are user edits, also while an agent call waits for a
  layout.
- Records of the open diagram stay in memory, so a save writes one record and its content.
- On open, a diagram with no version gets a "First opened" version. A diagram that differs from the newest version
  gets "Changed outside the editor" (another tab, git, file sync).
- Summary (`describeChange`) against the previous version: added, removed, changed and moved nodes by name (counts
  above three), connections and flows by count, renames, style changes.
- A selected version covers the editor canvas with a read-only React Flow instance that starts at the editor viewport,
  so people compare the same area at two times.
  Meanwhile the editor canvas, flow panel and top-bar edit controls are `inert`. The editor canvas is also read-only,
  because React Flow listens for Delete on the whole document. The editor engine pauses; window key and
  clipboard handlers do nothing.
- A new version (also from an agent call) ends the preview.
- Restore replaces the content as one undo step (`restoreContent`) and saves at once.

### Export

Export renders a second, read-only React Flow instance at a fixed size (the export stage), with its own engine in
manual mode. A stage session (`src/export/stage-session.ts`) opens the stage and gives images and video frames of a
moment. Per video frame, the exporter:

1. Sets the time.
2. Waits for the React commit.
3. Captures the stage: Chromium in the desktop app (see "Capture window"), snapdom on the website.
4. Passes the capture to mediabunny or modern-gif.

The browser frame rate has no effect.

- CSS transitions are off on the export stage (`data-export`): they run on wall-clock time.
- The GIF encoder reads each frame from a canvas with `willReadFrequently`, which Chromium keeps in CPU memory. A
  canvas in GPU memory gives transparent pixels after a restart of the GPU process, and the GIF then gets a blank
  frame.
- The canvas grid is off in exports unless the user turns it on: it is an editing aid.
- The animation tab shows a preview strip of five export-stage frames (the real camera path and framing). In a render,
  it shows the time left from the frame times so far.

The image tab:

- **Selection.** Only selected nodes, their child nodes and the edges between them (`detachedSelection`, as in copy
  and paste). A node without its parent takes its absolute position. On by default; the label counts the nodes.
- **Copy.** Copy PNG and Copy SVG use `writeImageToClipboard`. The image goes as a promise, so the click keeps its user
  activation during the render. An SVG goes as text, and as `image/svg+xml` where `ClipboardItem.supports` accepts it.
  Alt+Shift+C copies the selection or diagram as a PNG from the editor (`copyDiagramAsPng`), because the browser keeps
  Ctrl+Shift+C.
- **Editable images.** "Keep the diagram in the file" embeds the diagram (or the selection without flows) for Import
  (`src/export/embed.ts`):
  - PNG: an `iTXt` chunk before `IEND`, keyword `application/vnd.diagrams+json`, zlib-compressed JSON.
  - SVG: a `metadata` element with the same JSON, compressed, in base64.
  - Off by default, because anyone with the file can read the diagram, sensitive fields too. The settings keep the
    choice.
- **Preview.** Renders at the scale of its box. Size estimate: from the preview for a PNG, from the real file for an
  SVG.

The Mermaid tab writes the diagram as flowchart text for GitHub Markdown (`diagramToMermaid` in
`src/export/mermaid.ts`), without the export stage.

- Cards, shapes and boundaries become nodes and nested subgraphs. Text nodes, flows, icons and positions stay out;
  Mermaid has no place for them and does its own layout.
- Each node colour becomes a `classDef` and a `class` line. A class sets only the stroke, in a middle tone, because
  GitHub draws on a light or a dark page with fill and text colours from its theme. Boundaries with their kind colour
  get no class. The import finds the kind again.
- Import reads the fill (the stroke for a grey fill) from `classDef`, `class`, `:::` and `style`, and takes the
  nearest palette colour (`nearestColor`). A canvas 2D context turns CSS colour names into numbers.
- Classic bracket shapes, not `@{ shape: … }`, for older Mermaid versions. Data store cards become cylinders, other
  cards rectangles.
- Node ids come from titles (`api_gateway`), so the text is easy to edit by hand. Ids that are Mermaid syntax, such as
  `end`, get a `node_` prefix.
- Direction `LR`, or `TD` when most edges run down; nodes and edges in position order along it.
- A boundary title starts with the canvas name of its kind (`Kubernetes namespace`). The import matches it before
  keywords and ignores the detail on line two.
- Mermaid rejects two different end markers on a link, so such an edge keeps only its end marker. The export
  reverses an edge with only a start marker.
- A browser test exports, draws and imports each template.

The Mermaid tab also writes a flow as a sequence diagram (`flowToMermaidSequence`). Calls are solid arrows, responses
dashed, and `error` steps end in a cross. Node steps and captions become notes. The latency follows the event. `;`
and `#` become entities, because Mermaid reads them as syntax.

### Text description

`describeDiagram` (`src/export/describe.ts`) writes the diagram as text for screen readers and image alt text. It
lists canvas text, boundaries with parts, parts with kind and lines, and connections. Flows and paths become
numbered steps: nodes in travel order (as in the log), event, latency, level and caption.

- Editor and player: a visually hidden canvas region, "Description of the diagram". The export stage has none, so
  captures do not change.
- Export dialog, Description tab: text to copy or download. An SVG export (also `render_image` and the CLI) puts
  the name in `title` and the text in `desc`.
- Order: `readingOrder` (`src/model/graph.ts`), along the main edge direction, as in the Mermaid flowchart.
- `nodeAriaLabel` (`src/canvas/aria.ts`) gives the React Flow `ariaLabel` of a node: title and kind ("Postgres, data
  store").
- `edgeAriaLabel` names an edge by its ends and label ("Browser to API gateway, HTTPS"). Without it, React Flow uses
  node ids. A focused edge draws wider, in the selection colour.
- Page content below the top bar is the `main` landmark, so the top bar stays the `banner`.
- `useDocumentTitle` sets the tab title ("Order system – Diagrams").
- Properties row controls take the row label as their name (`aria-labelledby`): "Name", not only "edit text".

### README export

The README tab saves a dark and a light image and writes a `picture` element for the reader's colour scheme
(`src/export/readme.ts`). GitHub supports `prefers-color-scheme` in a `source` element.

- Images: `renderDiagramImage` (PNG) and `renderDiagramVideo` (GIF of a flow or the traffic), as in `render_image`.
  Dark renders first.
- Alt text: the description as one paragraph (`descriptionParagraph`), because an empty line ends an HTML block in
  Markdown.
- The export URL encodes paths, because `srcset` splits its value at spaces.

### Web page export

The Web page tab saves one HTML file that plays the diagram without other files or network
(`src/export/html-export.ts`). It plays from a drive, GitHub Pages or a pull request; an image or video cannot.

- A second Vite build (`scripts/standalone-player.ts`) bundles `src/standalone/main.tsx` into one IIFE script, one
  style sheet and the package licence texts in `standalone/`. The dev server builds them on first request and after
  each change. The export fetches them, so the app bundle has no player.
- Player: `PlayerStage` as in Present, with a flow picker, no exit button, and the viewer's colour scheme.
- Only what the diagram needs: its icons from the icon sets, Lucide icons outside the player bundle as icon data for
  `createLucideIcon`, and the `latin` and `latin-ext` app and diagram fonts as data URLs.
- The player build replaces `lucide-react/dynamic` and the icon set files with empty modules (the real ones add
  several megabytes).
- Diagram and icons go in `application/json` script elements, with `<` as `\u003c`. In script and licences, `</script`
  becomes `<\/script`, because an HTML parser ends a script element there.
- At the end: licence texts of the player packages and fonts, because MIT and OFL ask for them in every copy.

### Release notes

The What’s new page (`#/releases`) lists published releases and notes. They come from the GitHub releases API in the
HTML media type, so GitHub renders mentions and pull request links. Drafts stay out.

- Live site (deploys only full releases): no pre-releases.
- Preview site (`VITE_RELEASE_CHANNEL=preview`, deploys `main`) also lists these, with a Preview mark:
  - pre-releases newer than the newest full release. A new full release replaces older pre-releases.
  - a Next release entry: commits on `main` after the newest release (GitHub compare API), no merge commits. Each
    shows its first line and links its pull request (`(#23)` of a squash merge) or commit. Without new commits, the
    page shows no entry. The entry needs no pre-release.
- The build embeds the fields that the page reads (`scripts/release-notes.ts`, `virtual:release-notes`), so visitors
  do not call GitHub (limit: 60 calls an hour per address). A build makes one call (two on preview), with no token.
  Changed notes show after the next deploy.
- Dev server or failed build fetch: the page fetches the releases itself and shows no Next release entry.
- The Next release entry links the installers of the newest `main` build: the published pre-release with the newest
  `preview-<run>` tag. The Preview app workflow publishes one at each push (`docs/RELEASING.md`). An immutable
  release keeps its files and tag. The release list and the compare call exclude these pre-releases. Links
  point only into `releases/download/<tag>/` of that build.
- `cleanReleaseHtml` rebuilds the notes from an allowlist of text elements, with only `http`, `https` and `mailto` link
  targets as attributes. Scripts, frames and non-HTML-namespace elements go, with their content. The page inserts the
  rebuilt nodes, never an HTML string.
- Only the website links to the page. The desktop window connects only to the app and has the updater.

### Share links

The Share link tab makes a link with the whole diagram, to play with no account, server or file
(`src/share/share-link.ts`). Own link code: no dependency, no licence.

- A format letter starts the data after `#/s/`. `y` is current. `z` (raw deflate, `CompressionStream`) opens
  (test: `samples/z-checkout-flow.txt`).
- A `y` link carries the diagram JSON without `$schema`, id, timestamps and save counter (`linkJson`), in four steps:
  - **Implicit ids** (`link-ids.ts`). Random ids (`n_4k2j9x0q7a`) repeat and do not compress. The id keys are `id`,
    `source`, `target`, `parentId`, `fromStep` and `rejoinStep`. In them, each id becomes its prefix and a number in
    order of first `id` (`n_3`). The first `id` keeps only `n_`. Text outside the id keys is unchanged. Other id-like
    values there get an escape `~`. A test checks
    that templates and the newest format sample have ids only there, so the list misses no new id field.
  - **A context model** (`link-model.ts`) predicts each JSON bit from the last 1, 2, 3, 4 and 6 bytes, the word, the
    JSON key, the key with the word, and the longest earlier match. A mixer combines them. Two refinement stages
    correct the result. A binary arithmetic coder writes the bits. Integers and a curve table only, so every engine
    gives the same bytes.
  - **A dictionary** (`link-dictionary.txt`, about 158 KB, from `node scripts/link-dictionary.mjs`). Both ends first
    train the model on all template JSON. A template link takes a few hundred characters. A hash test pins the
    dictionary. A change to the dictionary or model breaks old links, so use a new format letter.
  - **A frame**: JSON length (varint), a 16-bit FNV-1a checksum and the coded bytes, in base64url, then `x`. A cut or
    damaged link gives an error. No link ends in a character such as `_` that Markdown and chat apps leave out.
- The model trains on the dictionary slowly, so the browser runs it in a module worker (`link-worker.ts`). Node and
  tests run it in the same thread.
- `MAX_LINK_JSON_BYTES` limits link JSON, and so the work of a damaged link.
- `samples/y-checkout-flow.json` and `.txt` pin the format: the test expects exactly that link on all CI systems.
- Above `LONG_LINK_CHARS`, the tab warns that some chat and mail apps cut the link. `share-link.test.ts` keeps the
  Order system, with its text, below an eighth of that limit.
- The data is in the fragment, which browsers never send to the site. The shared page decodes, migrates and plays it
  in `PlayerStage`. Save a copy stores it as a new diagram.
- The desktop app links to the share website of its settings. The website links to its own address, so preview shares
  preview links.

### Installable website

A tablet cannot run the desktop app, so the library offers to install the website (`src/install`). The installed app
opens from the home screen in its own window and works offline. A folder works where the browser has the folder API
(`canOpenFolder`, `canFollowFolder`), with no check of the device. The MCP server needs the desktop app.

- `public/manifest.webmanifest` and `public/icons` (from `pnpm app-icon`; the maskable and Apple touch icons fill the
  square) make the website installable. Chrome needs no service worker for that.
- Chromium fires `beforeinstallprompt`, and the offer shows an Install button. On tablets the website keeps the event,
  so Chrome on Android adds no install bar. Other browsers get one line of steps.
- iPad: the offer also says the Home Screen app keeps its own diagrams (iPadOS gives it separate storage).
- The offer shows only on tablets, not on phones or in the installed app; it stays hidden once closed. The manifest
  lets any browser with an install command install the website, and the installed app registers the service worker
  on each device (`runsAsInstalledApp`).

#### Service worker

Only the installed app registers the service worker (`src/sw/service-worker.ts`, own `tsconfig.sw.json` with the
WebWorker library).

- `scripts/service-worker.ts` writes the file plan of each build (`planAssetList`) to `assets/sw-assets-<hash>.json`
  (the hash names the build). Then it builds `sw.js` at the site root, one script with that path.
- At install, the worker fetches the page, public files and precache (about 4 MB). It does not fetch the diagram
  format schemas in `public/schemas`, because only text editors use them. Precache: the entry, its
  on-demand chunks (editor, Present, template and share pages), their static imports and WOFF2 fonts.
- Then the installed app asks the worker to fetch the rest (icon sets, layout engine, Mermaid, video export; about
  13 MB in total), unless the browser saves data.
- `assets/` files have a content hash: cache first. The worker ignores `Vary`, because a server can vary on `Origin`
  and module script requests send one.
- Pages and other files (standalone player, licence texts) keep their names: network first, cache only
  offline. A navigation waits 4 s for the network, so a new version shows at once when online.
- A new worker waits until no old page is open and the old worker ends its work. Then it deletes the old page cache
  and hashed files outside the new build.
- While a new worker waits, the installed app asks it to fetch every file of its build too. A page that reloaded into
  the new build then works offline before the old worker ends.
- `e2e/offline.spec.ts` builds and serves the website, then checks:
  - a tab without a worker;
  - the installed app without internet, also Tidy up after the full fetch;
  - a new version while online;
  - the full fetch of a new version while its worker waits;
  - the clean-up after an update.

### New version in an open tab

A deploy removes the files of the old build, so an open tab cannot load its chunks, workers, fonts and icon sets
(`src/new-version`). When such a load fails and the server does not have the entry script of the tab, the app saves the
open diagram and offers a reload. At a page change, the app reloads the tab at once. The app does not reload the tab
when a save failed, a dialog is open or an export runs (`useReloadHold`). In these cases the app shows the offer and
names what a reload stops. If the reloaded tab gets the same build, it shows an error and does not reload again. After
a deploy, a web page export in an old tab also stops. Its player files have no hash and come from the new build.

### Folder on the website

In Chrome and Edge, the website can keep the diagrams in a folder that the user picks (`src/folder`). An agent such as
Claude Code then works on the diagrams through files in that folder. The user installs nothing and runs no command.

- `showDirectoryPicker` gives a folder handle. IndexedDB keeps the handle, so the folder opens again after a reload.
  After a browser restart, the browser can ask for the permission again: the library then offers "Open it again".
- Opening or closing a folder reloads the page. `bootstrapStorage` opens the folder before the app renders, with the
  cached repository of the desktop app. The diagrams in the browser stay, and show again after "Close folder".
- Files: `<id>.diagram.json` in the folder, as on the desktop (`src/persistence/diagram-file-name.ts`). Chrome has no
  trash, so a delete moves a copy to `.diagrams/deleted/<id> <time>.diagram.json` (out of git) and removes the file.
  A delete through an agent call is then not final either.
- A worker scans the folder every 750 ms: file names, sizes and change times. Chrome slows the timers of a hidden page
  to one call a minute, but not the timers of a worker. The page reads a changed file and compares it with the last
  text that the app read or wrote.
- Before a write, the app reads the file. If it differs from that last text, the app does not write it, and loads the
  change from outside. So the app never writes over an agent change that came between two scans. The app version
  stays in the version history.
- A save that changes only the save counter, measured sizes, `$schema` or the format does not write a file of the
  folder. Linked files on the desktop follow the same rule.
- The open diagram loads a change from outside at once, unless a change of the user waits for its save. Then it offers
  "Load newer", as the desktop app does.

The agent folder `.diagrams` (`src/folder/agent-channel.ts`), when "Let agents use this folder" is on:

- At each open, the website writes the tool list with JSON Schema inputs, the diagram format as JSON Schema, the icon
  list, the skills and a guide (`README.md`, written last). A `.gitignore` keeps `calls`, `results`, `status` and
  `deleted` out of git.
- Tool calls: the agent writes `calls/<name>.json` with a tool and its arguments. The worker reports the file. The
  page removes it, runs the tool with `runAgentTool` as the MCP server does, and writes `results/<name>.json` and the
  images of the result as PNG files. Calls run one at a time in file name order. A file that is not JSON gets three
  scans to finish its write.
- Access: a program that can write `calls` can also change the diagram files of the folder, and the tools act only on
  those diagrams and on the open tab. So the call files give no new access, and the website asks no confirmation, as
  the MCP server of the desktop app. A call that does not name a tool of `tool-definitions.ts` gets an error result,
  and nothing runs.
- After a change from outside, the website writes `status/<id>.md` with the output of `lint_diagram`, and
  `status/<id>.png` from `render_image`. An agent that changes a file directly sees the result.
- The user gives Claude Code one line for its `CLAUDE.md` that names the guide. The agent button shows the tool runs on
  the website too.

Firefox and Safari have no folder picker. There, the website can show a folder only to read
(`src/folder/followed-folder.ts`):

- A folder that the user drops anywhere on the page gives a directory entry (`webkitGetAsEntry`). The website lists the
  top of the folder again at each read, so new and removed files show. An empty folder works too. Without a drop
  handler, Firefox opens a dropped folder in place of the website, and the tab loses its unsaved changes.
- A file input with `webkitdirectory` gives the files of the folder and of all its subfolders. Firefox reads such a
  file from the disk at each read, so a read once a second shows a change. The list of files stays as it was at the
  pick, and an empty folder gives no files and no name. Thus the setup offers the drop first.
- `switchRepository` replaces the repository without a reload, after the app goes to the library. The repository
  keeps changes in the tab and writes nothing. A badge in the editor and a note in the library say so. A reload ends
  it.
- When the browser cannot read a file, the diagram stays and the library shows the problem until the file reads again.
- There is no agent folder. The setup offers two downloads: a guide for direct file changes (the rules, an example
  file and the JSON Schema) and the icon list. It also gives the line for `CLAUDE.md`.

### Build options

`readBuildConfig` (`src/desktop/build-config.ts`) reads the `DIAGRAMS_*` variables of a build, and Vite puts the
result into the bundles as `BUILD`. The options give a self-hosted copy its own website address and release
repository. A value that the build cannot use stops the build.

`DIAGRAMS_REPORT_URL` and `DIAGRAMS_REPORT_KEYS` (age public keys, separated by commas) set the report server of
[problem reports](#problem-reports). They have no default, also not in the official build, so that a fork without them
sends no report. A report server needs keys, because the app sends only encrypted reports.

[BUILD.md](BUILD.md#docker-image) describes the Docker image of the website. It takes the website, repository and
report options as build arguments.

## Desktop app

The React app in Electron, plus file storage, agent control, the website handoff and GitHub Releases updates.

### Processes

- Main process (`electron/`): window, diagram files, agent server. No DOM.
- Preload: a typed API on `window.desktop` (`src/desktop/contract.ts`).
- Renderer: sandboxed, context isolation, never imports `electron`. Loads `app://diagrams` with a CSP in production,
  the Vite dev server in development (hot reload).
- Main-to-renderer requests: one correlated RPC with timeouts and cancellation (`electron/renderer-rpc.ts`).
- Capture window: a second, hidden renderer for image and video captures (see "Capture window").
- `new URL('app://diagrams/').origin` is "null" in Node. Origin checks compare scheme and host (`originOf`).

### Window

- No system frame; the page header is the title bar. System buttons: an overlay in the header colour (Windows, Linux)
  or traffic lights (macOS). `titlebar-area` CSS variables keep headers clear.
- A fixed 44 px drag strip tops every page, also without a header. Interactive elements and dialogs do not drag.
- Back and forward: app buttons, Alt with arrow keys (Command with brackets on macOS), mouse side buttons (no browser
  buttons).
- macOS menu bar (`electron/app-menu.ts`): app actions, reload and page zoom in each build, but developer tools only on
  the dev server. Reload saves the diagram first, as a window close does. Chromium gives a key to the page first, so the
  edit items ask the canvas first and use the system command only in a text field. Cut, copy and paste keep the
  Electron roles, because these send the clipboard events that the canvas reads.
- `pnpm app-icon` renders `build/icon.svg` to `build/icon.png` (1024 px), `build/icon.ico` (16 to 256 px) and the
  macOS menu bar icon `build/trayTemplate.png`.
  - Unpackaged app: shows the icon on the window and macOS dock (Electron otherwise shows its own).
  - Packaged app: uses the executable or bundle icon.
- The window restores position, size and maximized state on a connected screen, shrunk to fit if the saved one is gone.

### Capture window

The desktop app captures PNG images and video frames with Chromium, not with snapdom. This applies to each stage
session: the export dialog, Alt+Shift+C, the README tab, `render_image` and the command-line render. SVG images stay
with snapdom, because Chromium gives only pixels.

- snapdom copies the stage into an SVG, and the browser draws that copy again. Chromium captures the pixels that it
  drew. With 3,094 nodes, `render_image` takes 3.1 s to 3.9 s, not 25 s to 28.5 s. The MP4 of a flow in a diagram with
  58 nodes takes 25 s, not 116 s.
- `electron/capture.ts` keeps one hidden offscreen window on `#/capture` (`src/export/capture-window.ts`). It has the
  security settings of the main window. It opens on the first capture. It closes after 30 s without a capture, when
  its renderer stops, or when the last other window closes.
- The renderer sends the stage as data (`capture.open`). The main process keeps up to 16 stages and removes the oldest
  first. The capture window mounts one stage at a time.
- The offscreen device scale factor of the window is 1 on each display. A frame pixel is then one device-independent
  pixel, and the device pixel ratio is the page zoom.
- Captures run one at a time. For each capture, the main process sets the page zoom and the window size from
  `planCapture` (`src/export/capture-plan.ts`):
  - The page zoom gives the image scale, so Chromium draws text and lines at the image size.
  - Chromium zooms from 0.25 to 5. Below 0.25, a stage with a fixed viewport gets a smaller size and viewport.
  - React Flow limits the viewport zoom to its `minZoom`. For this reason, the `minZoom` of an export stage is 0.08, or
    its viewport zoom when that is lower.
  - Below 0.25, a stage that fits its view or follows a flow shows at zoom 0.25. The main process then makes the bitmap
    smaller.
  - The window has `zoomMode: 'isolated'`. Without it, Chromium keeps one zoom for each origin, and a capture zoom also
    zooms the main window.
  - The window has `enableLargerThanScreen`, because macOS otherwise keeps a window within the screen size.
  - Above 8192 px on a side or above scale 5, the stage session uses snapdom for images and video frames. A BGRA frame
    of 8192 × 8192 px takes 256 MiB, and a capture copies it more than once.
- A paint event can show a frame from before the last render. To find the correct frame, each render request gets a
  marker: two 4 px squares at the bottom left, in a row below the stage.
  - The left square has one of 8 colours. The right square has the inverse colour, so a background of one colour is
    never a marker.
  - The main process takes the first frame with the marker of its request and removes the marker row.
  - The capture window waits until the page zoom is in effect. It sets the marker after the React commits of the
    render.
  - A frame can be larger than the planned window, for example for a very small window.
- Chromium can draw text on an opaque area, such as a node card, with subpixel anti-aliasing, also in a transparent
  export. Images and video frames then get colour fringes. The capture window gives the stage `will-change: transform`,
  so Chromium draws grayscale text, as in snapdom images.
- An image renders its moment again until two frames in a row are equal, so late changes such as image decodes are in
  it. After 10 frames, it uses the last frame. A video frame uses the first frame with its marker.
- Each frame of an image comes from a new render with a new marker. In offscreen mode, `webContents.invalidate()`
  only sends the last frame again, so two frames from it are always equal. The main process calls it once per
  capture, because the frame of a render can arrive before the capture listens.
- `NativeImage` bitmaps are BGRA with premultiplied alpha. Video frames go to the renderer as RGBA with straight alpha,
  as `ImageData` expects.
- After a GPU process restart, the capture window can paint frames with the marker and a fully transparent stage. A
  GIF then got blank frames on a macOS runner with two apps on the virtual GPU. Thus on an opaque background, a frame
  counts only when at least half of its pixels are opaque. A restart alone does not spoil a frame, and edge pixels
  can be soft. On a transparent background, a frame counts only when no GPU process restart occurs during its
  capture. Otherwise the main process renders the moment again in a new capture window, up to 3 times, and then
  fails the capture. It also does not use a window again after a GPU process restart.
- When a native image capture fails, the stage session uses snapdom. When a video frame fails, the export stops.

### Storage

- The renderer keeps every diagram in memory (`cached-repository.ts`) for synchronous reads. Writes go to main in the
  background.
- Main writes atomically (temporary file, then rename) and retries the rename: Windows antivirus and OneDrive can hold
  a file.
- A write that fails removes its temporary file, because a full disk otherwise gets one more partial file at each save.
  The file list and the rescan remove temporary files that a crash left (`temp-files.ts`). They remove only the names
  that main makes for a known file. A second app or computer can write in the same folder, so a file must be one hour
  old.
- A file list waits for queued writes, so a reload after a change cannot read the old file.
- A folder watcher and a focus rescan report outside changes. A digest, size and change time per file tell outside
  changes from app writes. A known size and change time skip the read.
- That record changes only after a write or remove succeeds, so a failed write never looks like an outside change.
  A check that overlaps an app write counts for nothing.
- The size and change time of a read come from before the read, and those of a write from the temporary file before
  the rename. A record from a later `stat` can hold the size and time of an outside change, and the watcher then
  misses that change.
- Just before the rename, a write compares the file with the record. If another program changed the file, the write
  keeps that file and gives its text to the renderer as a change from outside (`kept-outside`), as on the website.
  Otherwise an autosave that ends just after a `git pull` replaces the pulled file. A save from a save dialog replaces
  the file.
- Repositories send `saved`, `save-failed`, `removed` or `remove-failed` when a save or remove ends (desktop: after the
  write). The library list refreshes on them. `watchSaveOutcomes` shows a run of failed saves once, again after a save
  reaches storage, and each failed remove.
- A delete never changes to a permanent delete without the user. If the trash fails, the file, the diagram and its
  versions stay; the library asks for a permanent delete, and an agent call fails. Versions go only after storage
  takes the delete.
- `openDiagramSession` (`src/store/document.ts`) owns the open diagram's saves: 400 ms delay, save on page hide,
  `flushPendingSave`. Unchanged content, as after a selection, writes nothing. A delete closes the session without the
  due save, so the file stays deleted.
- After a failed save, the session saves again after a delay of 2 s to 60 s, on the next change and on flush, until a
  save reaches storage. The changes are then only in memory, so the editor shows "Not saved" and asks before the user
  leaves it. Only the last save of a diagram reports its outcome, so a skipped older write cannot clear this state.
- "New diagram" stores the diagram at once, so Present, a reload and agent tools see it.
  - When the library shows again, `discardUnusedBlankDiagrams` deletes this window's empty new diagrams with the default
    name and no editor. The desktop skips the trash.
  - The marks live in window memory, so a reload keeps the diagram.
- Linked files sit outside the diagrams folder (for example a repository's `docs/`), so a diagram can change in the
  same commit as its code.
  - Open file links one (`electron/storage/linked-files.ts`); Save as a file links a copy.
  - A file that the folder scan lists is never a linked file: open and Save as use its folder id
    (`electron/storage/picked-files.ts`). Else the library shows the file two times. Main compares files by device and
    file id, so letter case, `..`, links and junctions do not matter. At start, main takes such entries and second
    entries of one file off the list, and keeps the files.
  - A linked file without the `.diagram.json` suffix must be a diagram in a format of this app or a newer one. Any
    `.json` file is in the open dialog. A `.diagram.json` file can hold any text, so that the library shows a damaged
    file as it does in the folder.
  - Id: `link-` and a path hash; list in `linked-files.json` in the user data folder. Remove from the library only
    unlinks.
  - `file-queue.ts` serves both kinds. Watchers on linked folders and the focus rescan report git or editor changes.
  - Main moves a damaged list to `linked-files-damaged-<time>.json`, keeps the entries that it can read and tells the
    user once. The list write flushes the temporary file to disk before the rename.
- Files use indented JSON with numbers to two decimals, for small diffs.
- `app-settings.json` in the user data folder holds the app settings. Each key reads alone. A key that is not there or
  not valid takes its default. The other keys of the file stay in use.
- The app does not write a linked file when only the save counter, time, measured sizes, `$schema` or the format
  change. A diagram that a person only opens must not alter the repository file.
- Version history shows the last git commit of a linked file over the canvas, with a change summary (`git show
  HEAD:./<file>` through `files.committed`). Restore is one undo step. Git must be on the PATH.
- An unreadable diagrams folder at start shows the reason and "Try again"; agent calls fail at once with it.
- A `changed` event for the open diagram (another tab or program) offers "Load newer". A diagram gone from storage stays
  open with a notice; the next change saves it. `rev` stays the diagram's save counter.
- Until the user loads the newer version or keeps the open one, saves only record versions, so a due save cannot
  replace the newer version. Agent tools change nothing in that time and give the reason. A version that the app
  cannot read, for example a newer format, gets no save. The notice then offers an export.
  - A readable newer version can merge with the open diagram (`src/model/diagram-merge.ts`). The base is the version
    that the session saved or loaded last, so the merge sees which side changed each field. Nodes, edges and flows
    merge by field, and each field that both sides changed is a conflict with its own choice. The review shows the
    two sides and the result as three canvases in the preview layer of the version history.
- On close, the window saves the open diagram and waits for queued writes. A crashed renderer delays the close by at
  most 3 seconds (the save limit includes the renderer start).
- If that save also fails, the window asks first: save a copy, close without saving, or keep the window open. At the
  end of the system session the window does not ask, so it never stops a shutdown. On Windows, an unsaved diagram
  delays the shutdown, and the system lets the user end it.
- Electron cancels a quit when a window prevents its close, so the window quits again after the save. The agent server
  and folder watcher stop on `will-quit`.

### Background

The app continues to run in the background after its window closes, so agents can use it without an open window. A
setting turns this off.

- Start at sign-in (`electron/login-item.ts`): the Windows Run key, a macOS login item or an XDG autostart entry starts
  the app with `--background` (macOS: `wasOpenedAtLogin`). The app then shows only its tray icon.
  - The app adds the item one time, at the first start of an installed build. After that, the system keeps the state,
    so a change in Task Manager or System Settings stays. The settings read that state again when they show and when
    the window gets the focus.
  - A Mac app adds the item only from the Applications folder, because an item for a disk image or a translocated copy
    stops working when that copy goes. A failed add tries again at the next start.
  - The Windows uninstaller removes the Run key value. A package manager cannot remove files in home folders, so the
    autostart entry has `TryExec`: the desktop skips it after the program is removed.
  - Builds from source do not start at sign-in.
- The tools run in the renderer, so an agent call starts a hidden window when there is none. A call that only reads
  keeps it hidden. For a change, a setting shows the window without focus, shows it in front, or keeps it hidden.
- On Windows, a window that maximizes takes the focus. Thus a window that shows without focus gets its saved maximized
  or full-screen state at its first focus, and it does not save its state before that.
- A hidden renderer uses memory. A window that opened for agent calls and did not show closes 5 minutes after the last
  call. This close does not quit the app.
- A window that closes first saves its diagram. An agent call or an open from the tray in that time waits for the close
  and then starts a new window, because the renderer that closes cannot answer.
- On Linux, Electron shows the tray icon only if a program owns `org.kde.StatusNotifierWatcher` on the session bus, and
  GNOME has none without the AppIndicator extension. Thus the app asks the bus with `gdbus` or `dbus-send`
  (`electron/tray-host.ts`), and makes a new tray icon when a host starts. Without a host, a notice at each close or
  start at sign-in, and the settings, tell how to open and quit the app.

### Agent tools

- The MCP server runs in main on `127.0.0.1`. Calls go to the renderer for the ELK worker, Mermaid import, icon
  catalogue and rendering.
- Each app keeps one port of 27419 to 27428 (`agent-port` in the user data), so that several apps can run at once:
  two users, or a development build next to an installed app. The agent setup holds the port, so an app waits 10 s for
  a kept port that another program uses (an app that quits can still hold it). Then it moves to a free port, keeps it
  and tells the user to run the setup again.
- Without a kept port, an installed app takes the first free port from 27419, and a build from source from 27424.
  Thus a build from source does not take the first port of an installed app.
- Main and the renderer share `src/agent/tool-definitions.ts` (no DOM code). A tool without a handler fails the type
  check.
- `runAgentTool` runs calls one at a time in the renderer and owns their time limits:
  - A limit starts when the call leaves the queue.
  - At the limit the call returns an error. The next call waits for the handler to end, so it keeps its full limit.
  - A queued call that the client cancels never starts.
  - Main keeps only a long safety limit for a window that does not answer.
- A call that changes a diagram opens it in the editor, so the user sees the change. It commits one undo step
  (`oneStep`) that saves at once.
- Before the commit, `commitEdit` checks that the call is active and the editor shows the diagram. If not, the tool
  changes nothing and gives the reason. A diagram without an editor does not save.
- `commitEdit` describes the change in version history words (`describeChange`). The runtime adds it to the result as a
  `Changes:` line ("Added 4 nodes and 2 connections.").
- Checks without a full read (`src/agent/graph-checks.ts`):
  - `query_graph`: incomers, outgoers or neighbours of a node with their edges, or the shortest edge chain between two
    nodes (`findEdgePath`, the route of flows).
  - `lint_diagram`: issues with the nodes and edges they name.
    - `warning`: overlaps; nodes outside their group; nodes without edges; service, data and queue cards without a
      technology line; flow steps without a target; C4 diagrams (a card with a C4 type badge) with an element without
      a badge or key.
    - `info`: edges without a label, empty boundaries, cards with the same label (templates can have them on purpose).
  - A unit test keeps templates free of warnings.
- Tools that save, remove or change a diagram wait for storage (`untilStored`; desktop: after the file write). A failed
  write is a tool error, so the agent can tell the user; the change stays in the editor. The website handoff waits too.
- `layout_diagram` and Tidy up lay out a copy in the worker. `applyLayoutResult` applies positions, group sizes and
  routes to the current diagram. Changes made meanwhile stay.
- On commit, `fitGroupsToChildren` grows each group with new nodes around its children. Contents keep their canvas
  place when the group origin moves.
- `GROUP_PADDING_PX` (`src/model/graph.ts`: 56 px top for the label, 32 px other sides) serves layout, agent placement
  and editor grouping.
- Agents name nodes by id, same-call ref or unique label. An unknown or ambiguous name returns an error with the
  candidates.
- Tools give the `theme` field of a diagram as `settings`: fonts, background, snap, routing and the boundary and
  protocol colour switches. In tools, `theme` is always a colour theme, as with `--theme` and the render action.
  `update_diagram` rejects `theme` with an error that names `settings`. Without this check, the schema removes the
  argument and the agent gets no error.
- Unplaced new nodes go through ELK as a block, then next to their connected node, right of the content, or in a new
  row in their group. Agent positions stay exact.
- `render_image` mounts a separate export stage that measures its own nodes: a newly opened diagram has no node sizes
  yet.

### Security

- `/mcp`: only the loopback host name, no browser Origin, and the bearer token from the user data folder. "Connect an
  agent" shows and can reset the token.
- `/handoff/:code`: only a website in the app settings (and the dev server in development), and a deep-link code from
  the last 60 seconds, once. The code check answers other websites with `allowed: false` and takes no diagram from them.
- Renderer permissions: clipboard writes and full screen only. Handed-over diagrams always become new diagrams.

### Updates

[BUILD.md](BUILD.md#installers-and-releases) describes the installers, the release workflow, the attestations and
the SBOM.

- Channels: a normal version reads `/releases/latest` (never a pre-release); a beta or alpha takes the newest release
  of its channel or a more stable one. electron-builder writes only `latest*.yml` for GitHub; no channel files.
- `electron/updates.ts` policy per build (public releases; no token):
  - Windows, signed Mac build, AppImage: download; install on quit, or at once on Restart.
  - deb, other Linux packages: install only on Restart (the install asks for a password).
  - Mac without Developer ID signature (`macSigned` in the packaged `package.json`): a link to the new version.
  - Build from source, or no `app-update.yml`: none.
  - `main` builds from `preview-<run>` pre-releases (`x.y.z-preview.n`): none. electron-updater cannot compare these
    tags and offers pre-releases to any pre-release version, so beta and alpha apps skip them too.
- "Check for updates automatically" in the app settings (`autoUpdateCheck`, on by default) controls the checks at
  start and every 6 hours. Some computers have no internet access, or IT installs the updates. When the setting is
  off, only "Check for updates", a GitHub sign-in or a new update source starts a check, and that check also
  downloads and installs. When the setting comes on, `nextAutomaticCheckMs` checks at once if no check started in the
  last 6 hours.
- `DIAGRAMS_REPOSITORY` sets `publish` in `electron-builder.ts`, and thus `app-update.yml`. The release workflows set it
  to the repository that they run in, so a fork updates from its own releases.
  - With `DIAGRAMS_REPOSITORY_EDITABLE=1`, the user can set another repository. The app first checks that its newest
    release has the update file of the system. Without the option, the build can update only from its repository.
  - The updater keeps the feed of `app-update.yml` until the repository or the token changes (`setFeedURL`).
- `DIAGRAMS_GITHUB_APP` names a GitHub App for a private repository. The user signs in with the device flow
  (`electron/github-auth.ts`), which needs no client secret, also for the renewal.
  - `desktop:build` stops if GitHub does not start a device flow for the client ID (`scripts/github-app.ts`), so a
    build cannot ship a wrong client ID or an app without the device flow. Without a GitHub token, the build cannot
    check that the app is installed on the repository.
  - Before each check, `repositoryFeed` reads the repository with the token, else without a token. The app asks for a
    sign-in only if GitHub hides the repository without a token, so a public repository needs none. Without a token it
    reads the releases feed: the API permits only 60 requests an hour from one address.
  - Before a check, the app renews an access token that expires within 5 minutes. Each renewal replaces the refresh
    token, so the app writes the new tokens before it uses them.
  - `safeStorage` encrypts the tokens. On Linux with the `basic_text` key, the app keeps them only in memory.
  - The token goes to `setFeedURL` as `token`. With `private: true`, electron-updater reads `GH_TOKEN` from the
    environment first.
- Website download button: the latest release's installer (GitHub API) for the visitor's system (client hints, then
  user agent). Safari and Firefox report Apple silicon Macs as Intel, so a Mac without the architecture hint, other
  systems and failed lookups get the release page. It links only this repository's release files.
- The app registers `diagrams://` at each start. The Windows uninstaller removes it if it points at the installed app
  (`build/installer.nsh`); an update keeps it.
  - An AppImage installs no desktop entry, so the system cannot open `diagrams://` links with it. At each start, the
    AppImage writes its path into `~/.local/share/applications/diagrams-appimage.desktop` and makes this entry the
    handler (`electron/appimage-links.ts`). It keeps a handler that works, for example of the deb package, because
    the user installed that app. An update can give the AppImage a new file name and remove the old file, so the
    app then writes the new path into this entry and into the autostart entry during the quit.
- Before an update Restart, main saves the open diagram and waits for the writes (`prepareQuit`): on macOS, the
  update quit skips the window close step.
- When the install fails, for example after a cancelled password prompt of a deb install, the app undoes the quit
  preparation. The next window close then saves again. The update state becomes `install-failed`, with the reason, and
  the downloaded update stays ready for the next try.
- The updater of a signed Windows build accepts updates only from the publisher in `app-update.yml`.

### Handoff from the website

"Open in desktop app" opens `diagrams://receive?code=...`, which starts the app or reaches the running one. The
website asks each agent port which app received the code, and posts the diagram only to that app, with retries for 15
seconds. An app on the first port without this check is an older app, which checks the code when it takes the diagram.
Chrome asks once before a website reaches local devices.

The app takes diagrams only from the websites in its settings, because a website cannot make the app trust it. At the
first start of a build, the app adds the website of the build once and opens share links on it. A website that the
user removes stays removed.

A website cannot ask whether an app is installed. The Desktop app tab asks each agent port whether an app runs.
The website records that answer or a handoff (`dg:desktop-app-seen`) and then offers `diagrams://connect-agent`
before the download. That link opens the app at "Connect an agent", because only the app shows its access token.

The agent card and "Open in desktop app" show only on a computer. `deviceKind` (`src/lib/device.ts`) returns
`computer`, `tablet` or `phone`:

- User agent names a phone or tablet: that kind.
- Mac or Linux user agent with touch as primary pointer (iPadOS Safari, Chrome on large Android tablets):
  `tablet`. A touch-screen MacBook or Linux laptop stays `computer` (trackpad as primary pointer).
- Linux user agent with `window.orientation` (Chrome and Firefox: Android only, in every mode): `tablet`. This finds
  Android computers (Samsung DeX, Android PC builds), where the mouse is primary. The touch test is a second check.
- Windows: always `computer`; Windows tablets run the app.
- A keyboard with a trackpad changes nothing: Chromium on Android and WebKit on iPadOS keep touch primary; the
  trackpad adds only to `any-pointer`.

### Command-line render

`--render <file> --out <file>` renders a diagram file to PNG, SVG, GIF, MP4 or WebM and quits, for scripts and CI.
It uses `renderDiagramImage` (as the agent tool `render_image` does) and `renderDiagramVideo`.

- `electron/render-args.ts` reads the options before the single-instance lock, so a render runs next to an open app.
  The options are `--theme`, `--flow`, `--path`, `--step` and `--max-size` (`RENDER_USAGE`). Exit codes: 2 (usage)
  for bad arguments, 1 (message) for a failed render.
- `--theme` takes a built-in theme or a `.theme.json` file. Without it, the render has no app settings, so it uses the
  Light or the Dark theme, as the system is.
- `electron/render-cli.ts` opens a hidden window on the empty page `#/render`, with background throttling off, and
  calls `render.file` (`src/export/render-file.ts`). PNG images and video frames come from the capture window.
- The window gets no diagram files, agent server, updates or file writes. The macOS dock icon hides.
- A new temporary user data folder keeps the app settings, diagrams folder and agent token unchanged. Chromium on
  Windows locks the folder until exit, so each render deletes folders older than one hour.
- Chromium needs a display: on Linux CI, use `xvfb-run`.

### Render action

`actions/render` is a composite GitHub Action that keeps diagram images current with the command-line render.
`main.mjs` runs in Node; `lib.mjs` holds the tested parts (file patterns, image paths, the comment, the release).

- App: the action downloads the Linux AppImage of a release with `gh` and the job token. Runners have no libfuse2,
  which the AppImageKit runtime of older releases needs, so the action unpacks the AppImage. The app runs under
  `xvfb-run` without a display, and with `--no-sandbox` without unprivileged user namespaces. The `app` input
  replaces the download (this CI: the build from source).
- Version: without the `version` input, the ref of the action (`github.action_ref`) selects the release. If a release
  tag is at the commit of the ref, that release matches. If not, the newest stable release that the commit contains
  matches (compare API). A release does not change `package.json`, so the files of the action do not hold the
  version. A version tag without a published release stops the action with an error, because other repositories
  cannot download a draft.
- Major tag: after a stable release is live, an admin runs `pnpm release:major-tag` (`scripts/release-major-tag.ts`).
  It moves `v<major>` to the newest stable release of that major version, so a pin to `@v1` never gets a 2.x app. Only
  admins can move `v*` tags, so no workflow moves it, and the Release workflow starts only for `v*.*.*` tags.
- Files: only tracked files (`git ls-files` with glob pathspecs), so no `node_modules` or build output.
- Write mode renders each file next to it and outputs the image paths. The workflow commits them with its own branch
  and message.
- Compare mode diffs the base commit of the pull request with the checkout and renders each added, changed or removed
  diagram before and after.
  - Images go to the `diagram-previews` branch under `pr-<number>/<commit>/`; GitHub has no API for comment images.
  - `?raw=true` links work in private repositories for people who can read them.
  - One comment, found by a marker, updates at each push.
  - The token goes to git through `GIT_CONFIG_*` variables, not the command line; the log masks it.
- `base-app`: both apps render every matched diagram, also untracked files. Only diagrams with different images stay.
  One runner and a fixed render time make an exact byte compare enough. A diagram that the base app cannot open gets a
  note in place of its old image. With no difference, the comment says so, to show that the check ran.
- `base-root`: the base app renders the files at the same paths in that folder. Files on one side only show as new or
  removed. An app refuses a newer format, so without this input a format change gets no old images.
- `screens` and `base-screens`: the action compares two folders of app screenshots. This repository uses them and
  `base-app` for its display previews ([BUILD.md](BUILD.md#display-previews)).
- `samePixels` (`actions/render/png.mjs`) compares the screens: at most 16 pixels with a colour channel more than 8 of
  255 off. Builds of the same code differ a little at text edges and rounded corners; a real change moves hundreds of
  pixels.
- Red boxes mark the changes of a changed PNG on both images (`changedRegions` and `drawBoxes` in `png.mjs`):
  - Rows pair first, as in a line diff. Each row gets a hash of its colours at 16 levels.
  - Rows that occur once in both images are anchors. Anchors use the longest run in order. Equal rows next to an anchor
    pair too. Content that only moved up or down counts as unchanged.
  - In a run of unpaired rows, each row aligns with two rows of the other image: in order from the paired row above
    the run, and in order from the paired row below it. Both aligned rows stay between these two paired rows.
  - A pixel counts as changed only if no pixel of the other image at most 1 px from an aligned place has its colour.
    Chrome puts text and boxes on whole pixels. When the content above becomes taller by a part of a pixel, some text
    moves 1 px more or less than the content around it.
  - Rows on both sides count on both images where one of them changed.
  - Changed pixels group in 16 px squares. Changes less than 32 px apart share a box.
  - Groups of 16 or fewer pixels are noise (the `samePixels` limit). The nearest boxes merge down to 8 on each image.
  - A change on one side gives the other image a box with no height, which moves its cut-out there.
  - Outlines stay inside the image, so a page-wide box shows its sides.
- A comment image taller than 1000 px shows a cut-out of at most 800 px. The cut-out starts at the first change and
  ends at the last whole box that fits, before the next outline. The action cuts only a taller first box. The link
  under it opens the whole image and counts the changes outside. The action cuts each side around its own boxes; the
  heights can differ.

### Skills

`claude-plugin/` holds the skills and the Claude Code plugin manifest. The main process bundles it and offers the text
as:

- server instructions that point to the skills (Claude Code shows 4,096 characters);
- `skill://diagrams/<skill>/<file>` resources, in the file layout of the MCP skills extension;
- one prompt for each skill, with the name of the skill: `architecture`, `flows`, `infrastructure`, `review` and
  `threat-model`;
- a local plugin marketplace in the user data folder, written at start with the app version, for
  `claude plugin install`.

Hosts show prompts as commands, so a user who knows a skill finds its prompt by the same name. Claude Code keeps them
apart: `/diagrams:flows` runs the plugin skill, and `/mcp__diagrams__flows` runs the prompt (from the plugin server:
`/mcp__plugin_diagrams_diagrams__flows`). ViteMCP has no hook for an unknown prompt, so a route before the MCP endpoint
answers a `prompts/get` for an earlier name (`RENAMED_PROMPTS`) with an error that gives the new name. The prompt list
does not show the earlier names.

The `infrastructure` skill builds or checks a diagram from Terraform, Compose or Kubernetes files. The agent reads the
files with its client tools. The app has no parser, because the formats change often. Each node keeps its source as a
link (`Source: <resource address>` to the file on the code host), so a later check matches by address, not by name.

The server has no `skills/list` and `skills/get` methods (MCP skills extension, SEP-2640), because ViteMCP cannot
declare extensions.
Tests fail when a skill names a missing tool or icon.

## Network connections

The landing page (`src/library/PrivacySection.tsx`), its first line (`storageCopy().promise`) and the README promise
that the app stores no diagram outside the user's computer. The table lists every connection; a new one updates it and
those texts.

| Connection                                        | When                                                                                     | Data                                                                        |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| The website files, from its host                  | A visit; a feature that loads its code or an icon set                                    | Fixed paths. Hash routing keeps diagram ids and share data out of requests. |
| `api.github.com`, the latest release              | On a computer, once: while the agent introduction shows, and in "Could not open the app" | No diagram. Picks the installer for the system.                             |
| `api.github.com`, release notes                   | Build time. At run time only on the dev server, or when the build could not load them    | No diagram                                                                  |
| `github.com` releases, through `electron-updater` | Desktop app: at start, every 6 hours (a setting turns these off), "Check for updates"    | No diagram. A random install id. The GitHub token for a private repository. |
| `github.com/login`, GitHub sign-in                | A build with a GitHub App: sign-in, and the renewal of the sign-in before a check        | No diagram. The client ID and the GitHub tokens.                            |
| `api.github.com`, newest release of a repository  | A build with an editable update source: the user saves another repository                | No diagram. The GitHub token for a private repository.                      |
| Repository access, `github.com` or the API        | A build with a GitHub App: before each check. An editable update source: on save         | No diagram. The GitHub token after a sign-in.                               |
| `127.0.0.1:27419-27428` handoff code check        | "Open in desktop app"                                                                    | The handoff code only, loopback interface only                              |
| `127.0.0.1:27419-27428` handoff                   | "Open in desktop app", to the app that received the code                                 | The diagram, loopback interface only                                        |
| `127.0.0.1:27419-27428`, is the app running       | The Desktop app tab of "Connect an agent" opens                                          | No data, loopback interface only                                            |
| `127.0.0.1:27419-27428/mcp`                       | While the desktop app runs and an agent calls it                                         | Diagrams and images, to the connected agent                                 |
| The report server of the build                    | A build with `DIAGRAMS_REPORT_URL`: the user sends a report or deletes a sent one        | The encrypted report, its proof of work, the delete token. No diagram.      |

- Share links carry the diagram in the fragment, which a browser never sends. Links and exports use no network.
- The desktop renderer connects only to `'self'`, `data:` and `blob:`. `https:` links open in the system browser.
- `src/content-security-policy.ts` holds the renderer policy. `electron/app-protocol.ts` sends it as a header. The
  website build puts it in a meta element at the start of the page (`scripts/content-security-policy.ts`), with
  `connect-src` for `api.github.com`, the agent ports and the report server from the table. A meta element cannot set
  `frame-ancestors`, so other sites can show the website in a frame, unless the host sets `frame-ancestors` in a
  header.
- zod tests for eval when it creates an object schema, and the policy reports that test as a violation. App code
  imports `z` from `@/lib/zod`, which turns the test off (`jitless`). A lint rule blocks direct `zod` imports.
- `e2e/content-security-policy.spec.ts` builds the website and fails on each violation while it uses the main
  features. These features are release lookups, Tidy up, image and GIF export, Present, Mermaid import, share links
  and the handoff.
- Fonts, icons and Mermaid ship in the bundle.
- A connected agent sends what it reads to its model. The "Connect an agent" dialog says so.

## Runtime environment variables

These variables are for tests and development. They are not a supported interface, and a release can change or
remove them. The variables in "Build options" are a different set: the build reads them, and the app does not.

| Variable                     | Effect                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `DIAGRAMS_USER_DATA`         | The user data folder: settings, agent token and port, version history, reports                |
| `DIAGRAMS_DATA_DIR`          | The diagrams folder, in place of `Documents/Diagrams`                                         |
| `DIAGRAMS_AGENT_PORT`        | The port of the agent server, in place of the kept port                                       |
| `DIAGRAMS_HIDE_WINDOW`       | No visible window, taskbar button or focus: `offscreen` or `native`                           |
| `DIAGRAMS_AUTOSTART_DIR`     | The start at sign-in becomes an autostart entry in this folder, on each system                |
| `DIAGRAMS_REGISTER_PROTOCOL` | `1`: a build from source registers `diagrams://`. `0`: the app does not register it           |
| `VITE_DEV_SERVER_URL`        | A build from source loads the renderer from this Vite dev server (`pnpm desktop:dev` sets it) |
| `E2E_COVERAGE`               | The web end-to-end tests record coverage (see [BUILD.md](BUILD.md#tests))                     |
| `E2E_KEEP_CRASH_DUMPS`       | `1`: the evidence of a failed desktop end-to-end test keeps the crash dumps                   |

- The desktop end-to-end tests and `scripts/smoke-package.mjs` set the first four. The sign-in tests also set
  `DIAGRAMS_AUTOSTART_DIR`, and the smoke test sets `DIAGRAMS_REGISTER_PROTOCOL=0`. Thus a test run does
  not change the diagrams, settings, port, login items or link handler of the user.
- `DIAGRAMS_HIDE_WINDOW=offscreen` renders at full frame rate without a native window. Chromium throttles hidden native
  windows, so only the minimized-window test uses `native`.

## What the version number promises

Releases have semantic version numbers. `RELEASE_MAJOR` in `src/persistence/release-formats.ts` is the major version
of the next release.

Each release keeps these interfaces for every earlier release of its major version, also in 0.x. Tests and CI checks
enforce them:

- The diagram file format: each format that a release wrote opens with no loss (see "Change the diagram format").
  `src/persistence/formats.test.ts` opens the samples of each format. `scripts/release-formats.ts` checks the formats
  of the releases in CI, in `pnpm release:tag` and in the Release workflow.
- Images that hold a diagram and backup zip files. `src/export/embed.test.ts` and
  `src/persistence/import-files.test.ts` open their samples.
- The JSON Schema of each format at `/schemas/diagram-v<N>.json`. In the CI job "Release formats",
  `scripts/release-formats.ts --base` fails when a change edits or deletes a file in `public/schemas/`.
- Share links: each format letter after `#/s/` opens. The tests in `src/share` open the samples in
  `src/share/samples`, and `scripts/release-formats.ts --base` fails when a change edits them.
- Icon names: `src/canvas/icons/released-ids.json` only grows. `src/canvas/icons/released-ids.test.ts` checks that
  each name draws an icon, and `scripts/icon-ids.ts --base` in CI fails when a change removes a name.
- Theme keys: `src/themes/released-keys.json` only grows. `src/themes/released-keys.test.ts` checks that each key
  reads, directly or through `THEME_KEY_ALIASES`, and `scripts/theme-keys.ts --base` in CI fails when a change
  removes a key.

From 1.0.0, a release with the same major version also keeps these interfaces. A 0.x release can change them:

- The MCP tools of the agent server, their names and their arguments.
- The names of the skills in `claude-plugin/skills` and of the MCP prompts (`architecture`, `flows`,
  `infrastructure`, `review`, `threat-model`), because users call them by name.
- The command line: `--render` with its options and exit codes.
- The inputs and outputs of the render action.
- Theme files (`.theme.json`).
- The README settings for a copy on another host: the build options (`DIAGRAMS_WEBSITE` and the others), the report
  server variables and the Docker image tags.

These are internal, and any release can change them:

- Browser storage keys (`dg:*` in `localStorage`, the IndexedDB stores).
- The IPC between the main process and the renderer (`window.desktop`).
- Internal routes, such as `#/capture` and `#/render`.
- The runtime environment variables above, and the `--background` flag of the start at sign-in.
- The call, result and status files of the agent folder (`.diagrams/`). The website rewrites their guide each time it
  opens the folder.
- The `diagrams://` link format between the website and the desktop app.

## Limits

- `localStorage` holds about 5 MB per site; versions in IndexedDB do not count. The desktop app has no such limit. A
  typical diagram uses 20 to 80 KB. When storage is full, the app keeps the diagram in memory and asks the user to
  export JSON.
- The persisted zustand stores (settings and notices) write to `localStorage` through `localPersistStorage` in
  `src/lib/persist-storage.ts`. When `localStorage` is missing, blocked or full, they keep their state in memory only,
  and a change does not throw. Node 26 has no `localStorage` without `--localstorage-file`, and a browser can block
  site data.
- A browser can delete the storage of a site that is not persistent: Chromium and Firefox when the disk is almost
  full, Safari after 7 days of use without a visit. The app calls `navigator.storage.persist()` at a save while the
  storage is not persistent, at most once a day, because Firefox shows a prompt. The library in browser storage offers
  one zip file of all diagram files as a backup. Import keeps the id of a diagram when no stored diagram has it, so the
  links between diagrams stay.
- SVG export embeds HTML in `foreignObject`. Browsers show it; design tools can show it as one image.
- Performance budget: about 150 nodes, 200 edges and 600 particles at 60 fps.
