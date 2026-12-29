# Workspace presentation

`dist/panel-layout.js` owns desktop pane expansion only. `mountPanelLayout({workspace,graphButton,detailsButton,mobile?})` toggles `workspace.dataset.panel` between `split`, `graph`, and `details`. Starts graph-only when no node is selected; selection opens an equal split. Expand buttons toggle back to the split only when there is content; Escape cannot expose an empty details pane. On mobile these buttons are hidden and presentation resets to the existing graph/bottom-sheet layout.

The documented `atlas:node-selected` event restores `graph` mode to `split` so selecting a node always exposes its details. Selection preserves an already expanded details panel. The optional `events` argument defaults to `document` and supports isolated contract tests without graph/DOM globals. Mobile sheet opening remains graph-owned.

Styles are in `dist/style.css`; hosts/buttons are composed by `dist/index.html`. No model, graph, artifact, persistence, or HTTP dependency. Expansion means filling this app window, not the browser Fullscreen API. ResizeObserver in the graph handles its changed canvas dimensions.

Verification: desktop graph-only, details-only, restore split, Escape, and mobile breakpoint behavior. Pure presentation changes must not create undo history or mutate either data store.

`node --test modules/workspace/panel-layout.test.mjs` verifies repeated node selection restores hidden details, expanded details remain expanded, and mobile presentation stays split, using injected event/button fixtures.

Key revision, 2026-11-15: user requested desktop folding/expansion while retaining a default 50/50 split. Isolated this behavior so layout controls can be replaced without changing graph interactions or artifacts.

Key revision, 2026-11-15: selecting a node must reopen details after graph expansion. Consume the existing selection event rather than coupling graph code to workspace controls.

Discussion presentation (2026-11-15): consume `atlas:discussion-visibility {open}` to show the shared view in the details pane and reveal the existing mobile sheet. Graph selection preserves that conversation. No discussion persistence or model dependency.

The graph navigation rail starts hidden. `dist/shell-controls.js` restores its saved width and reveals it after the shell styles load, preventing unstyled controls during reload.

## Stable page navigation — 2026-11-15

`dist/navigation.js` owns URL/history orchestration via public events, never feature-private state. `dist/page-routes.js` is the shared pure HTTP/browser URL contract: /node/:id, /node/:id/chat[/:threadId], /artifact/:id, /artifact/:id/chat[/:threadId], /artifacts and /. Entity IDs are stable across rename/move. Discuss resolves a last-used thread and canonicalizes /chat to the exact thread URL with replaceState. Thread switches push history; browsing nodes while chat is pinned does not change its URL. Refresh restores after graph-ready and window load; popstate restores views without adding history. Async results are versioned to prevent stale navigation writes.

Consumes graph-ready/node-selected, discussion-shown/visibility and artifact-shown/store-shown/closed. Emits node-open/node-clear, discussion-open/close and artifact-open/close/store-open. Features own view state; this module uses their public HTTP read APIs for entity titles/validation. Its only source import is the shared route contract. The HTTP application and read-only snapshot recognize only these routes as shell fallbacks; unknown/config/data paths remain 404. A base href keeps public JS/CSS imports working on deep URLs. Published snapshots can restore node/artifact views but have no discussion data; chat routes state the local-only limitation.

Tests: modules/workspace/navigation.test.mjs covers URL round trips, denied paths, exact conversation restoration, Back with no extra history, and default-thread canonicalization. No graph/data mutations are needed.

UUID routing (2026-11-15): canonical node URLs contain node.uuid, including root/top-level categories. The navigation module maps public UUIDs to internal owner IDs using graph-ready metadata/public graph reads. Legacy internal-ID routes remain readable and replaceState to their UUID counterpart, retaining conversation ID and Back history. Source/thread events continue carrying internal IDs; history writes always map them to UUIDs. UUID navigation tests cover root/category URLs, legacy chat canonicalization, rename stability and unchanged internal discussion ownership.

### 2026-11-16 — explicit detail dismissal
The close icon beside Expand is visible on desktop as well as mobile; both share the graph toolbar border, background, hover and button sizing. Graph UI emits `atlas:details-dismiss` after closing the mobile sheet. Workspace consumes it to show only the graph on desktop, including from expanded details. Selection reopens details through the existing event. Dismissal preserves selection, chat and data. Chat header reserves space for both controls on desktop. Contract tests cover dismissal from split/expanded layouts, reopening, and the mobile boundary.

### 2026-11-16 — desktop recent-work navigation
The new feed is independently owned by modules/recent-work; this module retains graph pane layout and URL coordination. `/workspace` dispatches workspace-open and suppresses ordinary node/discussion URL writes while its own selection query is active. Navigating away dispatches workspace-close. Discussion surface='workspace' does not open or resize the graph detail pane. Tests cover workspace restoration and URL isolation; graph/mobile behavior remains separate.


2026-11-17: no selected node means no details pane on desktop or mobile, including initial load and navigation back to the graph root. The presentation module tracks the public node-selection event (`detail:null` clears it) and explicit node-discussion visibility; it never reads graph internals. `data-empty` hides the pane and disables expansion into empty content. Tests cover startup, clear, Escape, node selection, discussion close and both screen sizes.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

2026-11-24: The details scroll container reserves a stable scrollbar gutter, keeping toolbar and timeline widths unchanged when switching from short direct-artifact lists to long descendant lists.

2026-11-26 — Dashboard is now a same-window modal presentation over the current graph/Workspace. Its public `mountDashboard` host preserves the underlying view and URL; Back/Esc dismisses it, with tile dialogs taking priority. Dashboard owns its iframe, active lifecycle and focus/title restoration; Workspace does not import Dashboard storage or agent internals.

2026-11-29: Escape from visible desktop split or expanded node details now dismisses the pane to graph-only, matching the close control instead of resetting to split. A subsequent Escape is left to the graph highlight handler. Dialogs, editable fields, handled/composing/repeated keys, hidden workspaces and mobile sheets retain their own handling. Regression tests explicitly cover both desktop modes and repeated Escape.

### UI refresh — 2026-12-09

Owns the compact expandable shell rail in `dist/shell-controls.js`, navigation-label preference (`atlas.navigation-expanded`), and panel control icons. It imports only public presentation assets. Existing route, split-pane, selection and Escape behavior stays unchanged. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

Search and the Tile/Graph view switch occupy the top row. The collapsed native graph catalog sits below the right-edge navigation rail; the search and breadcrumbs remain at the top.

## Right-edge shell navigation — 2026-12-09

The navigation rail floats at the right edge, vertically centered within the graph pane. It scrolls vertically only when height is constrained; unread badges remain inside the rail. The shell provides `#graph-catalog-slot` immediately below the controls as a public mount point for Library. Library owns the chooser and its keyboard handling; the shell only owns placement. Search is wider at desktop sizes and remains at the top. Branch selection hides the complete rail. No camera, route or store changes result from moving these controls.

2026-12-09 navigation follow-up: expanded navigation labels every action, including Collapse, Refresh and Settings. Pointer focus does not draw a selection-like border; keyboard focus retains an inset visible ring. Input modality is presentation state on the navigation only. Existing handlers, collapsed icon tooltips and Escape behavior remain unchanged. The isolated presentation fixture checks labels, both focus modes, theme rendering and navigation persistence.

2026-12-12: node-panel expand/close controls share one rounded outer border and borderless inset buttons; removed the old separator/border-radius collision. Keyboard focus remains visible inside each button. The isolated button-theme fixture checks both themes without touching user windows or data.
