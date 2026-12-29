# Shared presentation

Owns semantic light/dark tokens, outline control icons, baseline control/focus/motion styles and appearance selection. Features retain their own layouts, state, APIs and handlers. No feature records or graph layout dependencies are permitted.

Public browser assets: `tokens.css`, `controls.css`, `icons.js`, `theme-init.js`, `appearance.js`, `theme.js`. Every app document loads tokens before its feature styles, the small pre-paint initializer, and the theme module. Paired CSS variables preserve meaning across both modes, including Safari 17; `data-appearance` selects System/Light/Dark and the media query handles System. Images, PDFs and source visuals are never inverted.

`createAppearance` accepts storage, apply and native ports; no persistence import. Browsers use localStorage plus storage events. Desktop's narrow appearance IPC persists a device preference across graph backends and restarts and broadcasts it to windows. Embedded app frames use the same-origin host bridge. Settings and the graph toolbar use the same picker. System mode follows OS changes through `color-scheme`/Electron nativeTheme, without page reload. Snapshots retain local appearance without private API writes.

The shell's navigation styling is workspace-owned. Topic glyphs and graph hues stay graph-owned; shared icons are generic controls only. Host selectors must not restyle portable artifact actions.

Mobile's web build copies the tokens into its self-contained bundle. The standalone extension mirrors tokens/controls locally, with a release test preventing drift. Both follow their host's system appearance; they do not read the desktop preference. Native desktop appearance is device-local `settings.json.appearance`, not graph or cloud data. No graph/artifact migration occurs. Presentation imports are public, explicit exceptions to feature isolation in `architecture.test.mjs`.

Revision 2026-12-09: introduced shared ownership to replace inconsistent per-host colors and controls. Layouts, APIs, content and feature interactions remain feature-owned. Failures saving a native choice leave the current appearance in place; storage-unavailable browser sessions can still switch locally. The native main/preload change requires rebuilding the desktop shell.

Verification: unit tests for persistence, native synchronization, stale reads, failures and disposal; isolated native presentation smoke for light/dark, embedded pages, portable artifact actions, graph preservation and responsive layouts. No user library or providers are used.

## Brand assets — 2026-12-09

`desktop/assets/icon.svg` is the canonical connected-tile mark. Three uses of the same hexagon geometry keep tile sizes equal; road endpoints meet their centers. `node scripts/build-icons.mjs` uses the existing Sharp dependency to regenerate the desktop PNG, Chrome SVG and 16/32/48/128 px PNGs. Chrome packages these checked-in mirrors independently without app dependencies. Regenerate after vector changes; release tests protect dimensions, manifest references and matching SVG bytes.

2026-12-09 typography audit: feature-owned controls and reading surfaces now reference `--ui-font` instead of repeating different system font stacks. Code and PDF text layers keep their intentional fonts. Project dates share metadata sizing; only counts use the larger statistic style.

The Graph-owned `dist/graph-codeviz-icon.png` is copied unchanged from [Codeviz](https://github.com/ethanyanjiali/codeviz), `desktop/build/icon.png`. It identifies the external app in both linked-node badges and connection controls; it does not replace Atlas branding or topic glyphs. The local asset works offline and keeps its original colors in both themes.

2026-12-10: isolated button-theme fixture checks production styles across six surfaces in light/dark and hover states, including Workspace-hosted discussion send/attach controls. Host color rules must be scoped to host-owned buttons; filled controls retain paired foreground/background tokens.

dist/presentation/activity.js exports animateRoads(graph) and pollView(callback, interval, {active, busy}). Roads stop on blur, hide or inactivity. Polling returns a cleanup function and stops while hidden. Inactive panels skip requests. Focused busy panels keep the normal cadence. Older shells without battery information use battery intervals. See activity.test.mjs.

### Full-window views

Mark a full-window surface that covers the graph with `data-full-view` on the dialog or section directly under the shell body. The shell derives coverage from native dialog open state or the section’s hidden attribute. While any covering view remains open, it hides the underlying workspace and removes the SVG scene from painting and animation. The measured SVG stays in place to preserve camera dimensions. The shared shell stylesheet supplies opaque dialog, backdrop and iframe surfaces. Contain overscroll on each view’s primary scroll panes. Leave partial dialogs unmarked so that the map remains visible around them.

The presentation smoke test scrolls Projects, Planning, Workspace and Dashboard, checks stacked Planning over Workspace, and verifies map restoration.

### Delayed library reads
`loadLibraryView({main,status,read})` in activity.js owns the initial loading state for Projects and Planning. Start with an inert, busy main region and a visible status outside it. The helper keeps a slow read alive, explains the wait after five seconds and restores interaction on success. Retry is explicit after a rejected read. Only use this for initial reads. No data is stored. The isolated desktop Projects and Planning smoke tests delay these reads.

### Entry rows and contextual actions

`dist/presentation/entry.js` and `entry.css` share rows and native popover menus across Projects and Agents. Callers escape content before composing row markup and own authorization, data and confirmation. Call `bindEntryMenus(document)` once per document. The Projects desktop smoke checks keyboard dismissal inside the parent dialog.

2026-12-27 · `entry.js` exports `memoryAttributes(attributes,escape)`. Projects and Agents share the compact disclosure, responsive label style in `entry.css` and an explanation of evidence and review timing. Hosts supply values and text escaping. This renderer performs no retrieval or state changes. Check the desktop Projects fixture at both widths.
