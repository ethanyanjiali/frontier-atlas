# Graph module

## Purpose and boundaries

Own the hierarchical topic graph and selected-node editing experience. Desktop has two equal-width panels; mobile details use an 80%-height bottom sheet. This module neither stores artifact bytes nor depends on artifact availability.

## Owned files

- `store.mjs`: disk persistence, add/rename/archive/restore, saved positions.
- `seed.mjs`: only for a new graph file, never reapplied over user data.
- `modules/graph/routes.mjs`: graph HTTP routes.
- `dist/app.js`: graph rendering, camera gestures, node panel, and editing.
- `dist/graph-view.js`: pure derived layout, depth-based visibility and cluster counts.
- `modules/graph/layout.mjs`: pure conservative compaction of saved positions.
- `modules/graph/state.mjs`: pure validation of persisted graph/Undo hierarchy before traversal or release capture.
- `dist/graph-drag.js`: pure branch membership and zoom/pan-aware parent drop-target detection.
- `dist/style.css`: graph and node-panel styles.
- `store.test.mjs`, `graph-view.test.mjs`: durable data and visual-model tests.

The graph's existing files retain their locations to avoid an unrelated wholesale rewrite. New features must not append their own state/UI logic to `dist/app.js`.

## Public interfaces

`GET /api/graph` → `{schema:1, revision, nodes:[...]}`.
`POST /api/nodes` with `{title,parent}`; `PATCH /api/nodes/:id` with either `{title}` or `{parent}`; `POST /api/nodes/:id/archive` and `/restore` → `{graph,node}`. Move/rename are separate atomic edits. `POST /api/graph/undo` returns `{graph,node:null}`. Public graph payloads include `canUndo`; private history snapshots are not sent to the browser.

## Reorganization and undo

Drag a node's label/card onto another visible node to reparent its whole subtree. The valid parent is highlighted and a temporary hint describes the move. Hidden descendants follow too. A click selects as before; background/root dragging pans; cluster badges retain zoom behavior. Empty-space drops, pointer cancellation, or Escape cancel without a write. Two-finger pinch cancels branch dragging and remains a camera gesture. The root cannot move; self/descendant/archived destinations are blocked on the server. The details panel also retains the keyboard-accessible “Move to…” parent selector.

Moving preserves stable IDs, descendant relationships, archive flags and artifact references. Position offsets move with the subtree; no artifact file is rewritten.

Undo is shown only in the graph toolbar, not in node details. Undo (↶, or Cmd/Ctrl+Z outside editors/dialogs) applies only to graph mutations: add, rename, move, archive, restore and re-layout. The store keeps the last 30 pre-edit node snapshots in `.local/graph.json`, serialized with normal writes and retained across restarts. Undo itself pops history rather than adding another entry. Graph state predating this feature has no retrospective history. Nodes created after the restored snapshot remain as archived identities so artifact references are not destroyed. Artifact captures/metadata and presentation/zoom/pan changes are never rolled back. There is no redo in this revision.

On selection the graph dispatches `document` event `atlas:node-selected` with `detail:{id,title}`. It does not call listener modules or depend on their state. Dialogs above the graph own their keyboard interaction; graph sheet key handling yields while a native dialog is open.

The composition HTML supplies the `#node-artifacts` extension slot in the selected-node panel. Artifact intake owns that slot and receives the panel's drop target explicitly; graph selection/editing has no artifact imports or API calls. Newly created nodes emit the same selection event and therefore have the same capture entry point.

Each node has stable `id`, `title`, `parent` (null at root), `x`, `y`, optional lifecycle timestamps. `.local/graph.json` is schema 1. Archiving flags the node and hides its subtree without deleting it; independently archived children remain archived on restoration. IDs referenced by artifacts remain valid after rename/archive.

Saved graph validation rejects duplicate IDs, cycles, missing parents, invalid coordinates/titles, an archived/missing root, invalid revisions and malformed Undo snapshots. Invalid files are left unchanged, never silently reseeded. Renaming to the current trimmed name, restoring an active node or moving to the current parent leaves revision/history/disk unchanged. Failed persistence leaves memory/disk at the prior committed state and does not poison later mutations.

Read-only release HTML supplies `data-read-only="true"`; mutation controls have `data-edit-control`, and drag gestures pan instead of reparenting. The release handler independently rejects every write. This does not change local graph persistence or APIs.

## Verification

`node --test store.test.mjs graph-view.test.mjs graph-drag.test.mjs modules/graph/*.test.mjs`. Changes to contracts also require artifact integration checks. Never run tests against the user's data file.

## Key revisions and motivation

- 2026-11-15: User-defined taxonomy, replacing assistant-invented tabs and workflows with two panels.
- 2026-11-15: Local JSON persistence and reversible archives, preserving work across browser/server restarts.
- 2026-11-15: Bigger readable nodes, semantic zoom and later collapse thresholds, following feedback that subnodes vanished too soon. Graph text is nonselectable during drag.
- 2026-11-15: Extract graph routing into its own adapter and emit selection events for optional node references. Graph file format and saved data remain unchanged.
- 2026-11-15: Provide the node-panel artifact slot as the primary capture entry point, following the user's paste/drop workflow. Keep intake and LLM logic outside the graph module.
- 2026-11-15: Add reparenting for evolving categorization, then direct drag/drop after the user found the selector too slow. Preserve node identities and prevent cycles at the storage boundary.
- 2026-11-15: Add graph-only durable undo and presentation-only desktop pane controls, following the user's request for reversible graph changes and more working space.

## Previous tree renderer: re-layout and depth consistency (superseded in the UI)

`POST /api/graph/relayout` applies conservative compaction and returns `{graph,node:null}`. `relayoutNodes(nodes)` is pure: preserve identities/hierarchy/archive flags, keep root coordinates fixed, close large empty coordinate bands, shorten stretched links by moving subtrees, and separate overlapping cards locally. A final hierarchy pass keeps descendants extending outward on their top-level branch's left/right side and separates sibling subtree vertical bounds (root siblings are grouped by side). This fixes short links that still doubled back through ancestor/sibling branches. Whole-subtree translations retain internal offsets until a deeper branch needs its own repair. Already compact, separated areas stay unchanged where possible. Link lengths are soft targets; branch clearance takes priority and can require longer links or moving a crowded top-level branch. Only changed positions/timestamps are persisted. Re-layout is undoable; a no-op creates no history entry. This is a local heuristic, not a guarantee of globally optimal packing or perfect stability across repeated clicks.

Zoom eligibility depends only on complete hierarchy depth. All active same-depth nodes appear/collapse together regardless of local crowding; off-canvas clipping still applies normally. Per-node collision rejection was removed after the user reported inconsistent sibling visibility. At the lowest zoom, only the root cluster remains. Re-layout/zoom handle crowding instead of silently hiding individual same-depth nodes.

The graph toolbar uses larger icon buttons (including an accessible Re-layout SVG icon). Node details have no Undo or Redo button. Visual interaction feel is checked manually by the user; depth, compaction and routing contracts have offline unit tests. See docs/TESTING.md.

Key revision, 2026-11-15: User requested conservative gap compaction, larger icons, graph-toolbar-only Undo, and synchronized zoom visibility for same-depth nodes. Added module/API/isolation regression coverage alongside these rules.

Key revision, 2026-11-15: Software under AI Infra remained inward-facing and crossed AI models/Technology despite shorter links. Added outward hierarchy constraints and sibling subtree clearance, with a regression fixture checking branch bounds and the renderer's cubic links. Reviewed a diagnostic before/after rendering of saved positions without writing user data.

Key revision, 2026-11-15: Pre-release review added persisted-state/Undo validation, meaningful no-op handling and failed-write recovery tests. A declarative read-only mode supports the user's selected hosted snapshot without a separate graph UI.

Source-badge navigation (2026-11-15): `atlas:node-open {id}` is a graph-owned public event that selects/reveals an active node without changing graph data. Discussions emit it rather than reading graph state or DOM.

URL integration (2026-11-15): emits `atlas:graph-ready` after initial load and consumes `atlas:node-clear` to return to the unselected view. Existing node-open/node-selected contracts drive navigation. Graph does not import routing or write history.

## UUID URL identities — 2026-11-15

Every node has a permanent public `uuid`, including `world` (AI/root), all top-level categories, archived nodes and new nodes. Existing internal `id` and `parent` values remain stable compatibility identities used by graph APIs, artifact links and discussion ownership. No name appears in newly generated node URLs. `identity.mjs` allocates UUIDs consistently across current nodes and all Undo snapshots, reusing an existing UUID suffix when appropriate. Existing UUIDs are validated for uniqueness/consistency; invalid data is never silently replaced.

GraphStore startup validates the original graph, adds only missing UUID fields, writes `graph.json.before-url-uuids.bak` once before migrating existing files, then atomically persists the upgrade without changing revision/history length. New files already include UUIDs; new nodes get a UUID at creation. Rename, move, archive, restore, re-layout and Undo preserve identities. `atlas:node-selected` now includes uuid and `atlas:graph-ready` includes public id/uuid metadata for navigation. No artifact/discussion store is modified.

Tests in identity.test.mjs verify every node/root/category and snapshot has a stable UUID, backup preservation, IDs/parent references unchanged, stability across all graph operations/reopening, and byte-identical artifact/discussion indexes.

Compact detail header (2026-11-15): removed the visible Node details caption row while retaining the aside accessible label. Node title and expand/close controls share one row. Discuss is a labeled/tooltip chat icon in the existing node-action toolbar, not a standalone row. Empty save-status paragraphs do not reserve space. CSS preserves existing element IDs and behavior.

## First hex territory prototype — superseded by greedy allocation below

The user requested a Civilization-like hex map after the tree became vertically stretched and fixed-size labels overlapped during zoom. `dist/graph-map.js` now owns a pure bottom-up territory layout and sibling-group reveal thresholds. `dist/graph-map-render.js` owns escaped SVG terrain, city markers and branch colors; `dist/app.js` retains selection, camera and existing edit contracts. Both assets are explicitly allowlisted and graph-owned in architecture checks. No rendering dependency was added.

Each topic occupies a rectangular patch of offset hex tiles, containing disjoint child patches and a reserved capital band. Territory area grows with branch content. Small siblings receive spare space beside large branches; top-level territories currently receive equal minimum footprints. Cities stay fixed while zoom changes visibility. Labels remain screen-sized; an entire sibling group appears only when capital/region label slots fit. Different branches can reveal at different zoom scales. Coarser display tiles keep the overview inexpensive; borders follow the underlying fine hex grid. Selecting a city shows its visible parent/child roads; the + badge zooms into children. Drag city onto city continues to reparent the entire subtree. Background pans, and root cannot be dragged into a new parent.

Layout is derived from active hierarchy in stable record order, independent of names and legacy x/y. Saved coordinates, Undo histories, references and schemas are untouched. Re-layout now rebuilds and fits the derived map without a persistence write or Undo entry. The old compaction endpoint and graph-view.js stay for data/API compatibility, but are no longer the browser renderer. Graph mutations still use durable graph-only Undo.

Prototype limits: territories are hex-edged rectangles, not organic borders. Packing may reposition neighbors after adding/reparenting; strict local geographic stability is not implemented. Equal top-level padding can leave empty land. Roads are simple orthogonal connections, not tile-routed paths, and may cross unselected regions. Narrow screens may initially show only the root until zoomed. No 3D, new relation type, migration, or publication is included.

Verification: `graph-map.test.mjs` checks descendant containment, disjoint sibling territories, sibling visibility, label separation over zoom samples, growth, rename stability, archive pruning, and input immutability. A read-only diagnostic of the current saved graph found zero visible-label overlaps across sampled scales. Browser overview and child reveal were inspected; a later visual recheck was blocked by an open browser extension UI. User manual UX feedback remains the next refinement step.

## Greedy growth revision — 2026-11-15 (road/zoom refinements below)

User screenshots exposed misaligned borders from a second, coarser display grid and large empty rectangular reservations. Replaced shelf-packed rectangles with occupied axial hex sets. `graph-map.js` allocates one capital tile per node and only the additional connecting path cells needed to keep parent territories connected. Each ancestor owns the union of its own cells and all descendant cells. Sibling sets stay disjoint. Breadth-first growth minimizes added path cells; distance to the parent breaks ties. Larger top-level capital spacing keeps the overview readable, while deeper topics can be neighboring cities. Borders contain only exposed edges from these exact tiles. `graph-map-render.js` draws the same tile geometry at every zoom, with no artificial rectangle or second grid. Tile radius is now 84 world units (previously 24).

Placement snapshots (`id,parent,q,r,ownTiles`) are cached in browser localStorage under atlas:hex-placements:v2. They are presentation-only, not graph records. Unchanged ancestry reuses existing city positions. Additions use free boundary space first, expanding the territory locally. Moved subtrees are placed anew; unrelated positions are reused where feasible. If a region is enclosed or the cache is invalid, the module falls back to a fresh greedy packing. Re-layout explicitly discards the placement cache and fits a fresh map. A cleared browser cache also rebuilds deterministically. Graph UUIDs, saved x/y, discussion/artifact stores and durable graph Undo are untouched. Historical unused connecting cells may remain until Re-layout.

Visibility checks actual city label separation against same/shallower topics, combines thresholds for whole sibling groups, and enforces a minimum 1.4x zoom step between generations so one zoom does not reveal the whole tree. Camera maximum accommodates the deepest threshold. Selected parent/child roads now follow adjacent tile centers through the parent territory. Large maps still require panning; the map is 2D and greedy packing is not globally optimal.

On the current 71-node graph, a fresh packing used 78 occupied tiles and the desktop overview displayed all top-level cities. Sampled zooms had no label overlaps. Unit tests cover compact tile counts, connectedness, exact shared-edge cancellation, immutable geometry across zoom, containment, sibling separation, visibility, stable cached growth/reload/rename, archives and reparenting. Overview and zoomed territory were visually inspected in the local isolated preview.

## Earlier roads, hierarchy shading and detail visibility — 2026-11-15

User feedback: connections were invisible without selection, deeper tiles remained unlabeled despite large zoom, depth colors were indistinguishable, and Career looked detached from AI. Roads now render for every visible parent/child pair, with screen-sized arrowheads pointing to children, a contrasting halo, and stronger selection emphasis. `roadsMarkup` and `clippedRoad` in graph-map-render.js trim paths outside the city cards so arrowheads are not hidden. Connection accessibility labels name Parent → Child. Roads may share route tiles; this is not an edge-disjoint road network.

Layout reserves larger capital footprints when the number of child connections plus the incoming connection exceeds a hex's available neighboring ports. `hubShape` grows connected junction land until enough external neighbors exist. Large hubs have a stronger exact-hex outline and wider city cards. Cities are separated by at least two hex steps so paths can pass between them; top-level spacing is six steps for a legible overview. After city placement, bounded shortest-path search routes each relationship through parent territory or new free tiles, avoiding every other city center. Any newly traversed free tile is claimed for the parent and its ancestors. All road cells are thus occupied land; no implicit bridge across empty space. The root's routes remain visible across the overview, including AI → Career.

Map colors now use a branch hue family, distinct sibling variations and a much stronger nonlinear lightness progression with depth. Root-owned road land is visibly tinted. Rendered grid and borders still use the exact same axial hex geometry. There is no zoom-dependent secondary grid.

Removed the previous multiplicative 1.4x-per-generation threshold. Sibling visibility uses actual label spacing and modest additive depth steps capped at scale 0.9, so deep topics no longer require enormous hexes. All 74 current node labels were eligible by scale 1.2 in a read-only diagnostic. Fit also considers top-level card extents to keep edge labels inside the viewport.

Presentation cache is now atlas:hex-placements:v3; the first refresh rebuilds v2 layouts to provide road clearance and junction footprints. Later additions reuse valid positions; growth that cannot fit or an invalid/disconnected cache triggers repacking. No graph/artifact/discussion data migration occurs. Layout is still greedy: long detours and shared road segments can occur, and increasing degree can require rearrangement.

Tests cover contiguous occupied road paths, parent territory membership, avoidance of other city centers, default rendering and direction, clipped endpoints, high fanout and non-root hub expansion, deep-chain visibility, and depth/sibling shade differences. Existing containment, persistence-cache, archive/reparent and feature-boundary checks remain. The overview was visually checked with eight default root connections and arrowheads. A follow-up browser inspection was blocked by an open extension UI; final code checks were run locally.

## Earlier dual presentations and boundary gates — 2026-11-15

Motivation: long tile roads crossed one another and looked detached during dragging. Connecting through a parent's aggregate descendant territory also allowed a child to touch a sibling instead of the actual parent's land. Tile relationships now require direct shared edges between connected `ownTiles` sets. `tiles` remains the union of own and descendant land. Allocation searches only the parent's own frontier, places levels in breadth-first order, and reserves connecting cells for that parent. If packed cities enclose a parent, a fresh layout retries with increased clearance (bounded at 16 hex steps). Valid cached positions are retained where feasible; reparenting or blocked growth may repack the map. This is greedy packing, not a minimum-area optimizer. High-degree hubs still grow. On the current 74-node graph, this revision uses 328 tiles and 73 direct contacts.

`graph-map.js` owns tile allocation and sibling visibility (`createMap`, `mapView`, `placementSnapshot`); `graph-map-render.js` owns exact-hex terrain and `gatesMarkup`. A gate crosses one real shared boundary from parent to child, regardless of whether unrelated territories also touch. Selecting a city emphasizes its own, parent and child regions. Legacy road helpers remain for geometry compatibility/tests but are not rendered in Tile view. Cache key is `atlas:hex-placements:v4`.

`graph-mind.js` independently owns `createMind`, `mindView`, and `mindEdges`: a derived left-to-right tree with directed curves and whole-sibling reveal thresholds. It neither imports tile layout nor consumes tile positions. Both presentations read immutable graph records; neither uses legacy saved x/y as authority. `graph-city.js` and `graph-theme.js` share escaped city markup and branch colors only, with no persistence or layout dependencies. `app.js` composes the selected presentation and shared editing/selection APIs. New assets are explicitly allowlisted.

The Tiles / Mind map switch preserves selection/details, remembers the view in browser localStorage (`atlas:graph-view`), and keeps separate cameras for the lifetime of the page. Switching centers the selected node when there is one. Refresh restores the view preference and fits it. Re-layout rebuilds only the current presentation; graph-only Undo remains for data edits. During dragging the terrain stays fixed, all connection markup is hidden, and only city previews move. Drop on another city reparents through the existing API and then derives fresh geometry; background drop/cancel restores the existing layout. No free-placement data mutation is introduced.

Verification: deterministic tests cover direct parent-owned adjacency, connected own regions, cached growth/reparenting, independent layout results, immutable shared input, sibling visibility/label separation, archives, gate counts, directed mind-map edges, and architecture boundaries. Full suite: 114 passing tests. No Chrome UI validation; user manually reviews local appearance. No publication or data migration.

## Earlier broad territories and restored mind-map compaction — 2026-11-15

Feedback showed thin corridor territories, an unreadable one-column mind map, and Fit hiding all categories. Tile allocation now broadens each owned region into its axial convex envelope: parents first gain free neighboring capital cells, then a bounded flood adds only unoccupied interior cells reachable from existing land, deepest regions first. It cannot steal another node's land or break existing direct parent/child contacts. This trades additional filled tiles for broader regions; it is not yet a globally optimal area-packing algorithm. Leaf regions remain small. Current read-only diagnostic: 74 nodes, 784 occupied cells, 73 direct parent-child contacts. Cache v5 forces rebuilding the old corridor presentation once.

`dist/graph-compact.js` now owns the existing pure conservative compaction algorithm; `modules/graph/layout.mjs` reexports it for the unchanged server/API contract. Mind-map rendering uses this algorithm on a copy of saved positions, then reserves left/right overview lanes and translates whole branches. Saved coordinates remain untouched. Nodes lacking coordinates receive a deterministic two-sided fallback. Arrows attach to left/right card edges according to actual child direction. Neither presentation reads the other's geometry.

Fit frames the root and top categories instead of distant hidden leaves. At least the complete top sibling group is eligible at overview. A numerical check at 756×730 found all nine overview cards inside the panel for both views. Deep nodes still reveal in whole sibling groups. Tests cover directional edge anchoring, both branch sides, broad capital land, connected ownership, and immutable source records.

Chrome visual inspection revealed and led to fixing an off-center overview. Broader tile regions and the restored mind map were inspected; the final framing adjustment could not be rechecked visually because a browser extension panel blocked automation. Final framing was checked geometrically. The user continues manual interaction review.

Verification for this refinement: 116 tests pass, including the legacy server compaction contract. The compactness fixture allows the broader parent area rather than requiring road-sized footprints.

## Current Graph restoration — 2026-11-15

User rejected the lane-based substitute and requested the actual graph from before tiles. Restored from Git commit 975266c: `graph-view.js` supplies original saved-coordinate layout, depth zoom relative to overview, label sizing and counted subtopic badges. `graph-mind.js` is now a compatibility-named adapter/render module for **Graph**, using the original curve and card markup. It never imposes columns, translates branches into lanes, or compacts on page load. `app.js` selects its original Fit/reveal behavior. The Graph Re-layout button again calls `/api/graph/relayout`, using the original conservative server compaction and graph-only Undo; Tile Re-layout remains derived-only. Shared selection, UUID navigation, discussions and drag hiding remain current. Browser preference value `mind` is retained to preserve existing selections; visible label is Graph.

Tests verify exact root-relative saved coordinates, source immutability, original overview zoom transitions, counted badges, curved edge count, archive pruning and separate tile gates. Tile level-of-detail subdivision is a design proposal only: current tile geometry is unchanged in this restoration. A future version should collapse hidden descendants into parent regions rather than displaying their unlabeled footprint; no promise of exact regular-hex nesting (regular hexes do not subdivide exactly into smaller regular hexes at arbitrary scales).

Restoration verification: 115 tests pass. Chrome confirmed the original cards, counted badges, free-form saved positions and Re-layout action. Re-layout was applied once to the local graph during verification and is reversible with graph Undo. The original renderer's crowded overview remains visible with this larger dataset; restoration is not a claim that its older zoom-overlap problem is solved.

## Historical rejected Tile subdivision — 2026-11-15

User approved replacing the fixed-grid territory renderer: distant model children, unlabeled filler cells and invisible hierarchy made it unusable. The new `dist/graph-tiles.js` owns pure `createTiles`, `tileView`, `tileFocus`, `tileAncestry` and `hexPolygon`. It recursively places sibling hex regions around a parent city using local hex rings. Child polygons lie within the parent's incircle; their radius decreases with depth and sibling count. More than six children use a larger ring. There is no global fine-grid allocation or placement-cache persistence. Old graph-map modules remain legacy/tested code but the browser Tile mode no longer imports them.

At coarse zoom a node is one enclosing hex. As available screen space reaches the group's label threshold, all immediate children appear as smaller nested hexes. This is semantic subdivision, not an exact tessellation of a regular hex: unassigned interior remains the parent's background/road space. No fine grid or hidden descendant tile footprint is drawn. City coordinates remain fixed while zoom changes visibility, so wheel/pinch anchors stay stable. Names do not affect layout; adding/reparenting recomputes derived sibling packing without writing graph coordinates, IDs or history. Branch geographic positions may change after such edits.

`graph-tiles-render.js` owns terrain, decreasing depth border widths (6px root, 4.5px top categories, 3px next level, then thinner), related-group highlighting, escaped clickable ancestry breadcrumbs, and directed animated roads. Road routes use a visibility graph around other visible card rectangles. Roads connect only visible endpoints; offscreen ancestors are represented by the breadcrumb. Arrowheads retain direction when motion is disabled. CSS honors prefers-reduced-motion. Dragging continues to hide all connections and freeze terrain; no routing is done during pointermove.

Selecting a Tile parent focuses its immediate children at a readable scale and opens existing details. Panel resize reapplies that focus so expansion cannot undo the reveal. AI models was visually checked in Chrome with all six model children arranged around it and AI → Technology → AI models in the breadcrumb. An incoming crossing road observed in that check led to card-obstacle routing and visible-endpoint filtering; a browser extension panel blocked a follow-up screenshot. Tests cover containment, shrinking local scale, one visible region at coarse zoom, sibling reveal/label separation, parent selection focus, ancestry, direction, depth strokes, escaping, source immutability, archive/reparent behavior, and routing around unrelated cards.

The old restored Graph mode remains unchanged. No migration, dependency addition, publication or model calls accompany this Tile rewrite.

## Current rollback: shared hex grid with river roads — 2026-11-15

User rejected nested hex-region subdivision as defeating the tile map. The browser again uses graph-map.js and graph-map-render.js, with one shared axial grid and exact occupied-cell boundaries. graph-tiles modules remain dormant experimental code. Cache v6 invalidates the prior filled-grid snapshot; no graph data or other feature state is migrated.

Reduced redundancy by removing blanket axial convex-envelope flood filling, reserving only small free neighborhoods around parent capitals, reducing top-level separation from six to four hex steps, and pruning cells unused by active routes/capital footprints after cached edits or archives. Parent-owned land stays connected and shares an edge directly with child land. A same-input read-only comparison on the current 71 active nodes measured 746 tiles before versus 361 after. This is a bounded greedy layout, not globally optimal packing; longer branches may still need connecting cells.

The road renderer now draws continuous bank/bed/ripple strokes on rounded, occupied hex routes, flowing from parent toward child without arrowheads. It does not replace roads with moving arrows. Shared routes can still merge. Ancestor borders remain stronger; breadcrumbs, selection highlighting/child reveal and drag-time road hiding remain. Removed the artificial depth floor from reveal thresholds: complete sibling groups appear as soon as label geometry fits. Re-layout clears presentation cache only in Tile mode; Graph retains its restored explicit compaction behavior.

Tests cover river beds/no markers, archive pruning, connected ownership, direct contact and cached geometry. Chrome verification was attempted after rollback but blocked by an open extension panel; no claim of completed visual verification for this final grid iteration.

### 2026-11-15 — retained overview clusters
Tile mapView always retains root and all depth-one categories. Below the full-card threshold their labels shrink uniformly with zoom, keeping whole sibling groups and avoiding card collisions. Territory ownership therefore retains category colors rather than collapsing the whole map to root color. Deeper sibling thresholds, world geometry, placement cache, and Graph mode remain unchanged. Geometry tests now compare rendered label sizes and verify coarse-level cluster/color retention.

### 2026-11-15 — flower hubs and distance-aware placement
Cache v7 reserves complete axial hex rings before allocating descendants. Root and depth-one hubs have at least seven cells; branch depth and fanout can grow them to larger rings. Internal parents also reserve compact hubs. Candidate search minimizes newly allocated connector layers; its score penalizes parent distance and inward crowding, spreads siblings around available perimeter, and favors free neighboring space. Gate selection minimizes actual routed path length rather than proximity to the child alone. No post-placement filler is added. Re-layout reconstructs this derived geometry; saved graph coordinates and relationships stay untouched.

On the current 71-active-node local graph, fresh old/new layouts measured 287→6 connector-only cells, 470→200 total road edges, and 15→8 longest route. Total occupied cells decreased 361→275 despite larger capitals. Tests assert complete top-level hub neighborhoods, bounded connector land and short paths in a wide multi-parent fixture, in addition to connectivity, containment, cache reuse and whole-sibling zoom visibility. These are greedy placement heuristics, not a globally optimal packing guarantee.

### 2026-11-15 — readable detail, viewport edges and road junctions
Road construction now receives all zoom-visible nodes and a viewport predicate, retaining a connection when either endpoint is on-screen. Only label drawing is culled; off-screen parents no longer erase child roads. The river renderer paints all banks, then all beds, then all animated ripples so branch banks cannot cut across an already painted road. Widths/caps and reduced-motion behavior remain shared. Tests verify off-screen endpoint retention and layer order.

Complete sibling groups appear at 70% of the previous label threshold; labels scale to fit the most constrained visible group until full size is possible. Hub cell count increases card width and height (bounded); reveal/collision and road clipping use these actual dimensions. No geometry/cache/data migration is needed. Tests cover earlier group visibility, hub/card sizing and existing collision invariants.

### 2026-11-15 — fixed-size cards and local reveal decisions
Tile cards/text now retain their hub-dependent screen size at every zoom. Removed the global fit-scale shrink and the static hidden-peer threshold from mapView. A breadth-first pass proposes each parent's complete child group, testing actual screen-space rectangles against already visible labels and the proposed siblings. Hidden nodes in unrelated branches cannot suppress a group in available space. Root/top-level labels remain available at all scales; at extreme zoom-out this prioritizes persistent large labels over a no-overlap guarantee for that overview group. New descendants are never revealed through an overlap. Graph mode and persisted geometry stay unchanged.

### 2026-11-15 — centered collapsed cluster labels
Collapsed parent cards now anchor to the occupied tile nearest their represented territory's centroid. Expansion returns the card to its capital, and reveal proposals account for this movement before accepting a whole sibling group. Incoming roads extend through occupied child territory to the collapsed label anchor. All coordinates are derived; no saved placements or graph data change. After centering, overview cards shrink together only as much as necessary to resolve remaining rectangle conflicts; full-size cards return when space permits. This supersedes the persistent-overlapping-overview exception. Tests verify all visible card rectangles at coarse scales, contained anchors, connected route endpoints and immutable layout.

### 2026-11-15 — independent terrain hierarchy shading
Branch hue now stays identical from parent to descendant. Depth uses stronger lightness steps (91, 74, 57, 43, 32, 24, 18 percent before small sibling variation) instead of shifting hue. Selection retains full opacity for ancestors/descendants and only mildly dims other regions, preserving shade contrast.

Terrain ownership/borders use terrainNodes, independently of visible card lists. With hex radius >=14 screen pixels, every hierarchy level colors its own occupied tiles even when labels are collapsed. Below 14px show up to depth two; below 8px merge to top-level categories. This avoids tiny indistinguishable fragments only at distant overview zoom. No node visibility, geometry, cache or stored data changes. Unit tests verify hidden-descendant fills, label-list independence, same-hue depth contrast and coarse overview aggregation.

### 2026-11-16 — local node search and branch focus
`graph-search.js` is a replaceable pure matcher plus small mounted UI. The composition layer injects `getNodes` and `onSelect`; it does not fetch or persist data. It excludes archived branches, ranks exact/title-prefix/word-prefix/substring before edit-distance and subsequence matches, bounds results to eight, and displays ancestor paths for disambiguation. The search beside Tiles/Graph supports mouse, arrows, Enter and Escape. Selection uses normal node events/details/UUID navigation and reveals the matching sibling group before centering its displayed card. Search works read-only too.

`relatedNodeIds` in graph-theme.js defines related as selected node, its ancestors and all descendants. Tile fill/borders, hub outlines, cards and roads fade unrelated branches, preserving click targets and full selected-branch hierarchy shades. Graph mode is unchanged. Pure tests cover ranking, typos, archive exclusion, immutable input and focus membership. No layout/storage migration.

### 2026-11-16 — clear highlight without leaving details
The bottom toolbar has a Clear highlight icon. It resets only presentation emphasis (terrain, roads and cards), preserving the selected detail/chat, URL, camera and saved data. The next node selection restores normal branch emphasis. It is available in both presentations and read-only snapshots, and disabled when no highlight is active.

### 2026-11-16 — recent node shortcuts
`mountRecentNodes` in graph-search.js shows the latest three distinct opened nodes beside search (a second compact row on narrow panels). It consumes node-selected, stores IDs only in browser localStorage, resolves current titles/paths, and omits missing or archived branches. The composition injects live nodes and the same reveal/center navigation callback as search; graph render refreshes labels after edits. No server persistence or graph mutation. Storage failures leave session navigation usable. Tests cover current hierarchy/name resolution, archive filtering, deduplication and the three-item cap.

Visualizer chrome (2026-11-16): removed the visible title and moved the search/toggle/recent toolbar to the top margin; breadcrumbs follow below. Artifact entry is anchored at the bottom to free map space.

### 2026-11-16 — inherited topic icons
Top-level topics get a schema-constrained small-model icon suggestion from a fixed SVG allowlist; provider errors and invalid keys use deterministic title defaults. Descendants resolve their current top-level ancestor at render time, so reparenting changes inheritance without copying icon state. Long titles reserve icon space and wrap to at most two lines. Contract tests cover small-model selection, invalid output, offline fallback, reparenting and bounded labels.

### 2026-11-16 — Local clearance for crowded tile branches

A larger hierarchy exposed a fallback that doubled spacing for every city when one parent became enclosed. This produced long roads and a map so large that fit-to-panel made its tiles tiny. The allocator now retries with incrementally larger clearance around only the obstructed parent. Occupied-cell ownership, connected roads, complete capital rings, terrain colors and label rules remain unchanged. Browser placement cache v8 discards the previously inflated geometry without changing persisted graph coordinates or node data. A deterministic 89-node mixed-depth fixture checks bounded land/road growth, parent connectivity, input immutability and cache stability. Graph-mode layout remains independent.

### 2026-11-17 — Balanced Graph re-layout
`dist/graph-radial.js` is a Graph-only fallback after conservative compaction. For four or more main branches, a strongly vertical or one-sided layout is seeded around the root using subtree-weighted sectors, then relaxed with short-edge and card-separation constraints. Root and hierarchy are preserved; compact small graphs retain the conservative behavior. This is explicit Re-layout only, never a load-time rewrite. Tile allocation has no dependency on this module. Tests cover all-quadrant spread, bounded aspect ratio, root/input preservation and the existing Software-crossing regression.

### 2026-11-17 — Earlier whole-group detail reveal
A single adjacent child-card pair was preventing CUDA/Business from revealing otherwise spacious groups. Before rejecting a group, mapView now tries bounded half-tile label offsets around its existing tile anchors. It keeps full card sizes, reveals siblings together, preserves previously placed visible groups, and rejects unresolved overlaps. Roads extend to the final displayed card position; territory geometry and persisted coordinates are untouched. The regression fixture previously showed zero of six children at scale 0.8 and now shows all six without overlap. Existing zoom/group, road, cache and geometry tests continue to apply.


### 2026-11-17 — Shared Workspace detail views

Workspace hosts the existing node detail pane through `atlas:node-detail-mount {id,host,view,revision,threadId}` / `atlas:node-detail-release`. The graph module owns mounting, selection and restoration; no derived tile layout or persistent coordinates change. Understanding receives `atlas:node-view` and emits `atlas:node-view-changed` on toggle.

### 2026-11-18 — Soft aspect penalty for Tile allocation
Fresh tile allocation measures occupied land in Cartesian screen coordinates and adds a small cost when a candidate hub increases excess beyond a 1.25:1 width/height ratio. The penalty works in either direction. It only ranks legal candidates in the nearest available search layer: short parent connections, connected land and complete hex capitals remain primary. It never adds filler to square the map. This is a greedy heuristic, not an aspect-ratio guarantee for arbitrary hierarchies.

Existing placement cache v8 is intentionally retained; reloads do not move cities. Tile Re-layout applies the heuristic to a fresh layout. Ordinary additions score only new hubs while keeping valid cached cities in place (the existing enclosed-branch fallback can still repack). Graph mode, colors, visibility and river rendering are unchanged. Regression fixtures with three/five multi-level branches guard against tall or wide stretching, filler land and detoured roads, and verify deterministic output, cache stability and input immutability.

### 2026-11-18 — Preserve cached capitals during hierarchy growth
Recovering an older open tab exposed a cache invalidation bug: added depth enlarged a retained capital into a neighboring city, causing a complete repack. Cached capitals now keep the largest complete ring that fits their occupied neighborhood when requested growth conflicts. Fresh Re-layout still allocates full desired capitals. This preserves established positions while accommodating new nodes; it does not restore old graph records or remove newer topics. Regression coverage extends a shallow graph by eight levels and checks unchanged existing cities, connected land/roads and stable reloads.

### 2026-11-18 — Reversible tile layout exploration
`dist/graph-layout-session.js` owns presentation cache and up to 20 in-session re-layout undo entries (placement plus zoom/pan). It never calls graph/artifact APIs. Empty pre-load renders cannot overwrite a saved cache. Actual graph-record changes clear this presentation history so the shared Undo button then applies the graph's durable undo history; re-layout history itself is not persisted across refreshes.

Explicit Tile Re-layout uses a random seed to vary lower-level allocation order and nearby candidate scores. Root stays at the origin; top-level capitals stay within 30 degrees of their preceding direction, allowing radial distance to change for compact packing. If no layout fits, the operation reports failure and keeps the current layout. Ordinary rendering/loading is deterministic. Undo in Tiles first restores the latest presentation entry; Graph mode retains its own durable compaction/undo. Tests cover random alternatives, anchor preservation, multi-step undo/camera restoration, empty-startup cache protection and graph-edit invalidation.

### 2026-11-18 — Portable data location
The current storage contract supersedes historical `.local`/browser-only paths above: atlasPaths resolves the selected graph's files under the visible Atlas/Data/Graphs/<UUID> library. Feature schemas and IDs stay unchanged. Presentation preferences/drafts and tile Undo now persist through the library state endpoints. Credentials remain local; legacy sources remain recovery copies. See [library documentation](../../modules/library/README.md) for migration, graph isolation, failure boundaries and portable installation setup.

2026-11-18: Icon suggestions now request `purpose:'graph.icon', modelClass:'economy'`; provider naming and cost selection live in the injected model service. Layout, tiles, graph state and icon fallback behavior are unchanged.

### 2026-11-18 — Preserve framing on resize
`dist/graph-camera.js` supplies the pure resizeCamera contract: keep scale/overviewScale and world center, ignore zero-size hidden viewports. app.js updates the SVG viewport through that helper instead of invoking Fit or recentering selection on every ResizeObserver callback. Motivation: sidebar/window/panel size changes unexpectedly changed the apparent layout and zoom. Explicit Fit and Re-layout remain unchanged; no placement/cache algorithm was modified. graph-camera.test.mjs and the desktop fixture guard zoom/center and placement preservation.

### 2026-11-18 — Tile camera rotation
Tile-only toolbar controls rotate the view in 30° steps around the viewport center. `graph-camera.js` owns point/camera projection; `mapView(layout,scale,rotation=0)` performs sibling reveal and card collision checks in projected coordinates. Terrain rotates on the original axial grid while cards remain upright and roads use projected endpoints. Search, Fit, branch focus, viewport culling and drag hit tests use the same projection. Rotation never rewrites placements or graph coordinates, and Graph mode remains independent. The optional camera `rotation` (0–359 degrees, legacy default 0) persists per graph in Layouts/tiles.json and is included in re-layout Undo. This gives direct control over branch orientation without re-running allocation. Unit tests cover geometry immutability, roads, full-turn camera stability and legacy persistence; the isolated desktop smoke checks controls and mode switching.

2026-11-18 — Undo uses a left-pointing return arrow with an extended tail, distinct from the circular Tile rotation controls. Behavior and accessible labels are unchanged.

### 2026-11-18 — Persistent graph editing lock
The toolbar padlock toggles a per-graph viewing mode via `atlas:graph-read-only` in portable Workspace preferences. Startup awaits preferences before enabling graph actions. Locked mode hides editing controls and guards mutations, node reparenting, re-layout and Undo; pan/zoom/rotation, details, artifacts, discussions and Understanding remain available. Unlocking is explicit. This is an accidental-edit guard in the graph UI, not an API authorization/security policy or a whole-library read-only mode. Published snapshots remain permanently read-only. The desktop fixture verifies lock persistence, edit guards and separation from another graph.

2026-11-18 — Drag-to-reparent updates hierarchy without selecting/recentering the moved node or opening details. Existing panel/selection state is retained; a stationary pointer click still selects and opens details. This separates organizing the map from reading a node.

2026-11-18 — Read-only now covers all graph-owned content, superseding the graph-structure-only lock above. Artifacts, discussion sends/settings and Understanding revisions are blocked by a shared backend guard. Existing discussions can be opened without updating last-used state or creating a thread. Presentation settings/camera remain writable so navigation and unlocking work. Active jobs must settle before enabling the lock; failed persistence restores the previous toggle state. This remains a reversible user mode, not an authentication boundary.

2026-11-19: Restoring a saved camera now checks whether any node center is visible in the current viewport. If all are offscreen, fit the existing layout instead of reopening a blank canvas. Rotation and tile placement are preserved; no graph records are changed.

2026-11-19: Node edit actions (Add child, Rename, Move to, Archive) use fixed-width SVG icons with accessible names/tooltips; Add child updates its root-specific accessible label without replacing the SVG.

### 2026-11-20 — Graph rename consistency
Root rename updates its default icon from the new title inside the same undoable graph mutation. Successful UI mutations emit atlas:graph-changed; the graph dock consumes the event through its own catalog bridge. No layout or artifact storage changes.

2026-11-20: `select()` emits `atlas:node-details-request {id}` after the selection event. Node discussion views close to reveal the clicked topic details. Pointer-up on a completed move still returns before selection; panning, canceled drags and expand controls do not request a different details panel.

2026-11-22 — Supersedes the brief increased-retry workaround, which made the map too sparse. When compact greedy allocation blocks a branch, retry with candidate lookahead: simulate each capital and connecting road, then ensure every unfinished parent retains access to exterior free cells. Do not count a child's hub as parent road land. This avoids sealing branches before their children are allocated. The original 24 local-clearance retry limit remains; fallback route search is bounded to keep it compact. Valid cached maps remain untouched. The synthetic crowded-tree test checks completion, disjoint connected land, compact tile count, bounded roads, input immutability and stable cached reload.

2026-11-22 — Explicit Tile Re-layout computes in graph-map-worker.js. The toolbar shows an animated busy indicator while the main thread remains free for painting/navigation. Async layout commits only after success and rejects stale results if graph input changed; worker failure/timeout retains the previous map and Undo history. Worker lifecycle is bounded to 60 seconds and always terminated. Unit tests cover success/Undo/failure; the isolated Electron fixture checks real worker loading and main-thread timer progress.

2026-11-26: Composition mounts “Plan with this topic” in the node toolbar and consumes public `atlas:node-selected` identity/title events. It stages a Planning source pill using the topic UUID; graph selection alone never creates a task. Planning owns its separate graph-scoped store and does not alter node records.

2026-11-29: Graph-only Escape clears branch highlighting through the same action as Clear highlight; open dialogs, visible details, editors and drag gestures retain their existing handling. Show more/fewer nodes adjusts a bounded, remembered presentation preference (six half-octave steps each way). It changes the tile collision reveal scale or mind-map semantic depth, never camera zoom, graph records or saved territory placements. Default detail is unchanged; denser maps may use smaller labels to keep the visible cards apart.

## Generic context selection contract — 2026-12-04

`atlas:graph-pick-mode {active,ids:[stableUuid]}` enters a presentation-only branch picker. Node clicks emit `atlas:graph-picked {id,uuid,title}` without navigation, details changes or selection writes. Selected branches/descendants receive a visual outline; background drag still pans and node drag cannot reparent. Graph Undo is suppressed in this mode. Panel layout fills the graph, marks the selection-only presentation on the body/workspace, and restores its prior mode on exit. Graph controls, app launchers and library rail are hidden in that presentation; node search remains available and handles its own Escape before the picker; the picker owner retains its selected pills and handles Escape. Projects owns its staging controls and eventual context mutation, connected by desktop composition only. Regression coverage lives in selection and panel-layout tests.


### Whole-map tile Fit and zoom — 2026-12-07

Tile Fit now uses the complete territory bounds, including currently collapsed descendants, transformed for the current camera rotation. It no longer fits only top-level node centers or raises the fitted zoom to a label-reveal threshold. Card visibility stays a separate presentation decision. The pure `fitTileCamera(bounds,viewport,rotation)` helper reserves room for the graph controls and returns a centered camera without changing nodes or placement snapshots.

Wheel, zoom buttons and touch pinch share `constrainZoom`. The tile minimum is derived from the current complete map and viewport (`tileMinimumScale`: one tenth of the whole-map fit scale), rather than 35% of a stale saved overview. A growing graph or smaller window therefore cannot trap the user at an insufficient zoom-out level. Graph-mode zoom behavior and the existing maximum zoom are retained. Saved cameras still restore as before; ordinary resize preserves zoom and world center, and only explicit Fit reframes the map.

Regression coverage: `graph-camera.test.mjs` fits every hex corner across rotations/window sizes, tests large/grown bounds, validates the resulting saved camera and asserts unchanged tile placements. The existing isolated desktop-refresh smoke also checks rendered territory containment after Fit and zoom-out beyond the previous 35% floor. Its optional screenshot is `atlas-tile-fit.png` in the OS temporary directory. No personal graph is opened or rewritten.

### Topic codebase shortcuts — 2026-12-08

The topic toolbar has a folder/code icon. Its first use opens a compact Codebase dialog accepting an absolute Mac folder path or a `codeviz://open?source=<encoded folder or Git URL>` link. Links retain optional `backend` (Codeviz dev box), `path` (diagram level) and `sel`/`select` (part). Save once; subsequent clicks open that destination in the installed Codeviz app. The adjacent chevron edits/removes the link. Removing the link does not remove local files. This control lives in the shared node details toolbar, including when Workspace hosts that pane. It is absent from hosted snapshots and non-Mac browsers.

Owned files: `dist/graph-codebase.js` and `.css` own the isolated toolbar/dialog; `dist/graph-codebase-link.js` validates the source and constructs the encoded URL; `modules/graph/codebase.mjs` owns dispatch. Composition provides the `#node-codebase` slot and injects graph/preference readers. No new state is added to the graph rendering module or node schema.

A shortcut is the string preference `atlas.workspace.node-codebase.<node UUID>` in this graph's `Workspace/state.json`, using Library's existing graph/revision-aware atomic persistence. Plain local shortcuts remain absolute paths; links with destination options or Git/home-relative sources store the normalized full Codeviz URL. Existing path preferences need no migration. Empty means removed. It follows UUID identity across rename/move, is retained across archive/restore, and is not part of graph Undo or artifact storage. Another graph has separate preferences. Paths can refer to unavailable folders on a second Mac; editing the link repairs them. Workspace preferences are not exported in published snapshots.

`POST /api/nodes/:id-or-uuid/codebase/open` resolves an active node and its saved shortcut and calls `/usr/bin/open` with exactly one encoded `codeviz://open?…` argument. Local folder sources are checked on this Mac (including `~/` inside Codeviz links); dev-box folders and HTTPS/SSH Git sources are resolved by Codeviz without a local filesystem check. It never evaluates shell strings or accepts a command/path from the request body. Unsupported options/schemes, duplicate parameters, ambiguous `sel` plus `select`, control characters and oversized input are rejected. GET never launches. The existing loopback/session/origin checks apply. Missing local folder, unsupported platform and OS dispatch errors are explicit; successful dispatch is not proof that Codeviz connected, indexed or finished loading the repo.

An already-linked codebase may open while graph/content editing is locked, because it is navigation. Setting/removing the shortcut is hidden while locked. Hosted release handlers still deny the POST. No native Electron bridge or app rebuild is required for this backend/UI change.

Verification: `modules/graph/codebase.test.mjs` covers exact URL encoding, literal subprocess arguments, bad input/folder/app errors, real preference persistence/reopen, rename/move/archive/restore, graph isolation and unchanged graph bytes. Library tests cover the narrow read-only navigation exception; release tests cover private-path exclusion and denied launches. `scripts/desktop-codebase-smoke.mjs` uses a temporary profile/library, real routes and a fake OS launcher to exercise save/reload/open/change/remove, per-topic isolation, equal button heights, Escape and locked navigation. It never launches the user's Codeviz app or reads a real repository.

2026-12-08 visual correction: the linked Codeviz action now uses one rounded outer border, a uniform fill, a short internal divider and a centered settings chevron. Scoped child-button styles override the generic action padding/corners regardless of stylesheet order. The isolated UI probe now loads the complete app stylesheet list in production order and checks arrow centering, shared-control height and border geometry; it also captures the linked state.

2026-12-09 compatibility correction: Atlas's source-only validator rejected Codeviz's own dev-box/deep links. The shared parser now follows Codeviz's integration contract and preserves backend, level and selection across save/edit/reload/launch, with `select` normalized to `sel`. A pasted space between `codeviz:` and `//` is normalized without altering source/option contents. Remote Git/dev-box destinations must not be tested as local folders. Module tests cover the protocol options, literal dispatch, local validation, remote delegation and preference persistence; the isolated renderer exercises a complete dev-box diagram link. No real repository is cloned or remote machine contacted by these tests.

### UI refresh — 2026-12-09

Tile geometry, allocations, branch hues, camera, roads and visibility thresholds are unchanged. Graph renderers emit theme-resolved SVG fills/edges using public presentation tokens; the paired light/dark fixture asserts identical polygon geometry. Topic glyph ownership remains here. See [shared presentation](../presentation/README.md) for tokens and appearance ownership.

## Graph card spacing — 2026-12-09

Graph mode now derives collision-free screen-space card positions from saved anchors at the current zoom. Clear anchors remain unchanged; collisions spread in both axes, and children follow parent displacement. All eligible siblings remain visible, archives and hidden-descendant counts retain their contracts. Edges, hit targets and branch/search centering use displayed positions. This supersedes the old strictly untouched Graph display-coordinate rule; saved x/y, graph history and all Tile geometry remain untouched. Explicit Graph Re-layout retains its existing durable, undoable contract. `graph-view.test.mjs` covers dense vertical clusters, multiple zoom levels, deterministic results, clear anchors, archives and immutable input. This is local collision spacing, not an optimal edge-routing algorithm.

### Codeviz badges and agent questions — 2026-12-09

Linked topics show a small code badge on both Tile and Graph cards, with an accessible “Linked to Codeviz” label. The existing `atlas.workspace.node-codebase.<uuid>` preference supplies a boolean to the pure renderers; it does not enter graph records, layouts or published snapshots. `atlas:codebase-changed {uuid}` refreshes the presentation after a successful link edit/removal. Child expansion, selection and graph geometry remain unchanged.

The Codebase dialog adds an initially-off **Allow agent questions** switch. Its graph-local preference `atlas.workspace.node-codebase-query.<uuid>` holds the exact approved shortcut string. A changed destination without renewed permission, removed link, archived topic/ancestor, or disabled switch blocks future requests. No credentials are stored in portable preferences. Open-in-Codeviz remains independent of question permission.

Graph owns `codebase-agent.mjs` (active-topic projection and permissions) and `codeviz-client.mjs` (external adapter). Public injection: `codebaseAgent({readGraph,readPreferences,client?}) → {catalog(),tool(owner,{action:list|overview|ask,nodeId?,question?},{onActivity?})}`. Catalog exposes topic identity/title/enabled only. Default topic is the owning node; other topics require their exact ID and own permission. `server.mjs` injects this into Discussions; no Discussion code imports Graph storage or Codeviz credentials.

The adapter follows Codeviz's [native tool contract](https://github.com/ethanyanjiali/codeviz/blob/main/docs/integrations/NATIVE-TOOL.md). It discovers the authenticated loopback gateway from Codeviz's local Application Support `server.json`, rereads its token on each request and retries once on 401. It never uses the unauthenticated control API, spawns a CLI, sends a shell command, follows a redirect or selects a codebase by basename. Match is exact normalized folder plus backend ID/label/host; Git-source links must be changed to Codeviz's indexed folder path for questions. The Codeviz app must be running; dev boxes must be connected and shared with tools there.

Overview returns saved diagrams; Ask sends a bounded coding question to Codeviz's agent and polls its unsaved job every two seconds for up to three minutes. It rechecks the topic grant during polling, bounds responses to 2 MiB and model evidence to 24,000 characters, preserves code references/model/revision/index freshness, and reports offline/denied/timeout failures. Revocation stops polling; Codeviz may finish the already-submitted unsaved job. Returned answers are untrusted evidence sent to the user's selected Atlas chat provider, including custom providers. No model-specific MCP installation is required.

Tests cover exact remote/local routing, no basename guessing, token refresh, permission/relink/archive boundaries, failure/timeout/revocation, overview freshness, both badge renderers and a custom-provider Discussion loop with in-progress/success/failure history. Native fixtures cover switch persistence and live badges. These use injected Codeviz/model responses; no live codebase question or remote machine acceptance is claimed.

2026-12-09 badge refinement: linked cards use the actual Codeviz app icon inside the label, with reserved title space. The topic connection button uses the same local asset. Tile/Graph geometry and shortcut behavior are unchanged; full titles remain accessible.

### Granularity across camera zoom — 2026-12-09
Granularity clicks now skip visibility plateaus to the next distinct set of visible topics. The previous six half-octave steps in each direction could not collapse close-up views or expand distant views. The presentation preference now allows up to forty half-octave steps; existing values remain compatible. Tile reveal uses the matching bounded multiplier, while complete sibling groups, camera, saved layout and graph data remain unchanged. Controls disable at fully expanded/minimal views. `graph-map.test.mjs` verifies expansion and collapse across distant/close zoom, distinct click results, terminal behavior and unchanged placement snapshots.

### Graph cluster breathing room — 2026-12-10
The user prefers the original cubic curved connectors. The attempted orthogonal obstacle-routing change was removed. Crowded Graph cards now reserve 72 screen pixels between their bounds (previously 18), spreading dense clusters farther in both axes while descendants follow parent displacement. Clear anchors remain unchanged. The camera, saved positions, hierarchy, Tile geometry and Undo remain untouched. Graph visibility still includes every eligible sibling. Tests verify the larger clearance at multiple zoom levels, deterministic placement, unchanged input/clear anchors and cubic connector paths. This reduces crowding; it does not guarantee a crossing-free graph.

### Graph sibling cohesion — 2026-12-10

Individual collision avoidance still scattered children across unrelated branches (reported on CUDA). Graph-mode derived screen-space packing now groups depth-two-and-deeper siblings, compacts scattered or crowded families into a local two-dimensional footprint, and translates/reserves that footprint as a unit. Later families cannot interleave cards within the reserved area. Root branches retain their broad free-form anchors; clear compact families retain their positions. Descendants inherit their parent's displacement before their own family is placed. Curved connectors and 72-pixel card clearance remain.

This is presentation-only: saved coordinates, hierarchy, Tile mode and camera state are unchanged. It does not guarantee crossing-free edges or globally optimal parent-child distances. `graph-view.test.mjs` covers interleaved/scattered synthetic families at multiple zoom levels, compactness, disjoint family footprints, nested-child clearance, deterministic repaint and input immutability; existing graph presentation tests retain cubic connectors and clear root anchors.

### Resumable Codeviz questions — 2026-12-10

Supersedes the three-minute hard failure. Ask polls for up to 30 seconds per tool call, then returns `{status:'pending',jobId}`. The adapter retains the submitted job and exact machine/codebase/component binding; repeating the same question checks that job instead of submitting another. `status {nodeId?,jobId}` resumes polling and still revalidates the topic's exact grant. Pending is not evidence or a failed answer. At most 100 unfinished questions are tracked in memory; Atlas backend restart clears this tracking, and a subsequent status call says so rather than silently resubmitting. Codeviz remains the owner of its question/job lifecycle. Completed/error results release tracking. Discussion is instructed to finish a pending turn promptly and check the existing job on follow-up, rather than loop through its tool budget. Tests cover timeout-to-pending, one POST across retries, later completion, destination isolation and revocation.

Codeviz `repositories` discovery additionally lists up to 100 exact IDs/names of connected indexed repositories, without tokens or filesystem paths. Ask/overview/status can target a returned `codebaseId`, independently of the current artifact or topic. Unlinked repositories rely on Codeviz's authenticated gateway and machine-sharing permission. A matching linked topic retains its explicit Atlas opt-out, and a submitted job retains its original grant check during later polling. Arbitrary gateways, guessed IDs and folder/basename matching remain forbidden. Answers identify the queried repository; the conversation prompt requires relevance and source attribution rather than assuming the artifact's codebase. Tests cover local/remote discovery, unknown IDs, unlinked queries and linked-topic revocation.

### Drag beyond the current viewport — 2026-12-10
Moving a branch in either Tile or Graph mode pans the camera while the held pointer stays within 64 screen pixels of a canvas edge. Speed ramps toward the edge, independently of zoom, up to 520 pixels/second per axis. The branch stays anchored under the pointer as the camera moves; drop targets are recomputed even with a stationary pointer. Leaving the canvas pauses panning. Release, Escape, pointer cancellation/loss, window blur and a second touch stop the animation. Locked/picker/background gestures keep their previous behavior. Panning changes camera state only; a valid release still performs the existing single hierarchy mutation with graph Undo. Roads remain hidden during drag and terrain culling refreshes with camera movement.

2026-12-10 — The installation Codeviz toggle gates catalogs, all query actions and authorization rechecks. Disabled integrations hide node controls and tile/graph badges without removing saved links or grants.

### Tile recovery after edits
When growth or reparenting blocks a cached parent, the allocator releases placements for recently expanded child branches first, then tries a wider local repair. A fresh map has a bounded clearance retry budget. If it still cannot place a hub, the fallback rotates and packs complete child territories around each parent, reserving a spoke for the incoming road and another for unplaced siblings. This replaces the corner-root shelf layout. The session also recognizes old shelves by their one-sided capital positions and recovers a compact snapshot or rebuilds with the stale camera cleared. The resulting placement uses the existing snapshot format. No graph records change. The renderer marks a layout current only after computation succeeds. Run node --test graph-map.test.mjs graph-layout-session.test.mjs for blocked growth, rename, move, road ownership and reload checks.

The live tile session compares IDs, parent links, ordering and archive state before allocating. Metadata changes refresh the records and index while retaining tile geometry and the saved camera. Identical input reuses the layout without another snapshot write. Structural edits still recompute ancestry, roads and zoom thresholds. A reparented branch can retain its existing cells if the new parent touches it or can reach it through at most three free cells. If that blocks another pending change the allocator retries without the shortcut. Explicit Re-layout uses alternativeMap in both the worker and synchronous path. Dense graphs repack terminal branches first, keeping major hubs stable. Candidates must stay within limits on span, proportions, tile count and road length. When space is exhausted sibling leaves can trade positions. Opening an extremely elongated layout with long roads restores a compact undo snapshot if possible, otherwise rebuilds the map and resets the stale camera.

### 2026-12-21 — Tighter clustered overview
Fresh maps with at least 150 visible nodes pack whole branches first. Each rotation is scored by projected width, height, distance from the capital and road cost. Small interior groups need fewer spare connection cells. The root can use all sides. The optional compact flag on placement snapshots preserves the hub sizing policy through reopening and Undo. Older maps retain their placements until Re-layout. A full repack may move main hubs if it saves over 10% of bounding area without increasing the longest dimension and passes the road and density checks. Subsequent local variations cannot grow the compact bounding area. Graph records and Graph mode are unchanged. Run node --test graph-map.test.mjs graph-layout-session.test.mjs.

### 2026-12-21 — Limit gaps and road lengths
For large graphs, reserve ports for actual connections, retain first-level hubs and rotate child footprints independently of their approach roads. Favor shared boundaries and penalize long connections including shared road segments. Re-layout compares up to four root orders. A compact layout cannot be replaced by a candidate with more exposed hex edges, more empty cells touching at least three occupied neighbors, a longer maximum road, greater total road length, or larger bounding area. A material reduction in the combined gap and road score can also justify moving main hubs. Placement snapshots use the optional tight flag to distinguish actual-port sizing from earlier compact maps. Cached placements and Undo retain their original sizing policy.

### Tiles road animation

The desktop renderer passes pan and viewport dimensions to `riverMarkup` on each camera draw. After rotation and card clipping, straight sections and rounded bends determine which ripple paths enter the SVG viewport. The bank and ripple tests account for their different non-scaling stroke widths. Preserve roads at visible endpoints, crossings with both endpoints outside, and bank-before-bed layer order. The existing activity and reduced-motion controls still govern when visible paths animate. No layout cache or saved camera migration is needed.

### Startup reads
The server starts graph, workspace and tile reads concurrently to reduce waits on synced files. GraphStore.init({requireExisting:true}) rejects a missing configured graph without seeding one. The renderer starts its graph fetch alongside preferences and layout and uses both before restoring the camera. Verify missing-file behavior in store.test.mjs and actual node rendering in scripts/installed-app-smoke.mjs.

### Open question — slow first tile display on a fresh launch

On 2026-12-26 the user reported waiting at least 30 seconds for tiles on a fresh desktop launch. The cause remains unconfirmed. In two isolated runs with 306 synthetic nodes, saved placements and 30 undo entries, the backend became ready in 432–578 ms and the renderer reported terrain after 198–313 ms. These measurements exclude the initial app launch and do not reproduce the reported delay. Earlier cloud file stalls and system load are possible factors only.

Use `scripts/desktop-tiles-startup-smoke.mjs` for the isolated baseline. When resuming, distinguish launch to window, window to backend readiness, graph and presentation reads, and first visible terrain. Test delayed reads independently and preserve the user's active window and library.
