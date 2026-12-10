# Atlas UI refresh proposal

Status: design proposal, reviewed 2026-12-09. Supersedes the 2026-12-08 outline. This review does not implement or publish a new Atlas interface.

## Recommendation

Make Atlas and Codeviz feel like members of the same product family: a quiet neutral foundation, crisp outline icons, softly rounded surfaces, compact grouped controls, restrained depth, and consistent selection/detail behavior. Keep Atlas green as a small identifying accent rather than tinting text, borders and backgrounds throughout the app. Preserve the recognizable hex map and branch colors.

User clarification, 2026-12-09: preserve the current tile visualizer largely as it is. Its redesign scope is theme-aware shades, not replacement geometry or a new visual metaphor. The simplified map in the illustrative preview is not a proposed replacement for the existing tile map.

The largest improvement should come from hierarchy and composition. Many Atlas actions have equal visual weight even when one is primary and the others are occasional. Reduce that competition, make reading surfaces calm, and give related actions a common home. Do not achieve compactness by shrinking every label or putting every section inside a card.

## Evidence and limits

- Reviewed local Codeviz at `44d838a32bfc939a558eaf900e0931b80c3cc539` (v0.9.0 documentation); verified GitHub main matched. [Reference source](https://github.com/ethanyanjiali/codeviz/tree/44d838a32bfc939a558eaf900e0931b80c3cc539).
- Interacted with the running Codeviz backend in a separate in-app browser: cached SGLang diagram, Scheduler selection, Explain/Code/Chat navigation, chat suggestions, codebase selector, provider and Appearance settings, and Code workspace. Checked Escape from the chat composer and Code workspace. No model question, new analysis, provider change or source mutation was submitted.
- Examined desktop proportions at a temporary 1440 × 960 viewport, then reset it. The initial narrow browser exposed how the long top utility group loses space. This was not a complete responsive audit.
- Native app control was unavailable; Chrome automation was blocked by an open extension UI. Live findings cover Codeviz's browser surface. Native title-bar, remote-machine controls and window behavior still need a desktop walkthrough before implementation acceptance.
- Light appearance was inspected live. Dark appearance was reviewed from source tokens, without changing the user's appearance preference. The supplied desktop screenshot is an additional reference.
- Atlas comparison uses the user's screenshots and current main, artifact, Workspace, Planning, Projects and Study styles, graph theme/icons and architecture contracts. The active Atlas window was not navigated or refreshed.

The accompanying visual direction uses illustrative content. It is not an implemented Atlas screenshot or a complete interaction prototype.

## What makes Codeviz work

| Area | Codeviz evidence | Atlas application |
| --- | --- | --- |
| Canvas | Light `#f4f5f8`, dark `#08090d`; faint 22 px dot grid and peripheral low-opacity glows | Background establishes space without competing with content. Atmosphere belongs on the map, not behind articles or timelines. |
| Text | Light primary `#171923`, dark primary `#eceef4`; separate secondary/muted roles | Neutral body text restores hierarchy. Brand color should not tint whole paragraphs. |
| Category color | Eight theme-specific hues; category color mixed into nodes at 9% in light mode and 15% in dark | Color identifies an object. Use small colored icon tiles and selected outlines rather than saturated panels. |
| Shapes | 14 px nodes/groups, 16 px popovers, 20 px detail pane, 22 px Settings sheet | Establish a radius hierarchy. Rounded does not mean everything is a pill. |
| Depth | Shared glass surface: thin border, inset highlight, translucent fill and soft shadow | Reserve depth for floating chrome, menus and dialogs. Timelines stay flat. |
| Icons | One renderer, 24-unit SVG geometry, 2-unit rounded strokes, semantic service/library/data/chat/code symbols | Share optical size, stroke and meaning across every Atlas host. |
| Controls | Related actions share clusters; node actions remain separate from app utilities | Group by purpose; distinguish navigation, view controls and mutations. |
| Selection | Selected outline/halo, emphasized related edges, subdued unrelated objects | Make the relation between selection and detail obvious without making the rest of the map unreadable. |
| Details | Stable header/actions/tabs, scrolling content and grounded composer | Reuse pane anatomy, not just buttons. Content switches should not move core controls. |
| Settings | One sheet with section navigation and a consistent content region | Keep complex configuration out of daily workflows. |

References: [styles and tokens](https://github.com/ethanyanjiali/codeviz/blob/44d838a32bfc939a558eaf900e0931b80c3cc539/web/style.css), [icons and interactions](https://github.com/ethanyanjiali/codeviz/blob/44d838a32bfc939a558eaf900e0931b80c3cc539/web/app.js), [composition](https://github.com/ethanyanjiali/codeviz/blob/44d838a32bfc939a558eaf900e0931b80c3cc539/web/index.html).

### Adapt, rather than copy indiscriminately

- Codeviz uses 11.5–13 px metadata and some 26–32 px icon targets. Atlas's reading/organization workflows need more comfortable sizing: normally 40 px desktop controls and 44 px touch targets; 32 px secondary controls only where spacing remains sound.
- Its light muted token `#868c9f` on base `#f4f5f8` calculates to approximately **3.07:1**; dark `#6b7086` on `#08090d` to **4.06:1**. These are base-token calculations, not a composited-surface audit. Do not copy these pairs for small meaningful text. Target at least 4.5:1 normal text and verify actual backgrounds. [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).
- Escape did nothing while the Chat textarea held focus; source explicitly skips input/textarea targets. Atlas should preserve topmost-overlay → pane → selection dismissal, while protecting IME composition, open input menus and unsent text.
- No `prefers-reduced-motion` rule was found in the reviewed Codeviz stylesheet. Atlas must suppress nonessential transforms, flowing edges and shimmer when requested.
- Codeviz's utility cluster is already crowded. Atlas has more destinations: use a compact rail and responsive overflow, not a copy of the entire top bar.
- Native checkboxes remain in Codeviz provider settings. Keep native semantics but use shared Atlas visual styling and a full-row hit target, following the user's preference.

## Why Atlas looks inconsistent

Feature boundaries are valuable and should remain. Shared presentation ownership is the gap.

`dist/style.css` contains legacy generic `.action` and global control rules. Feature styles independently define colors, dimensions, corners, focus and selection. Projects declares a light color scheme and its own root tokens; Planning supplies another light/dark set. A source count found 142 distinct hex literals in artifact CSS and 42 in project CSS. These include legitimate state colors, so the counts indicate distributed styling, not a defect count.

The portable artifact-detail contract is the right starting point. Sharing a renderer does not guarantee identical appearance in Store and Workspace if host CSS changes its controls. The recent Codeviz split-button problem likewise demonstrated generic styles competing with a specialized control.

Source anchors: [main styles](../dist/style.css), [artifact styles](../dist/artifacts/style.css), [project styles](../dist/projects/style.css), [planning styles](../dist/planning/style.css), [graph theme](../dist/graph-theme.js), [architecture](ARCHITECTURE.md), [workspace contracts](../modules/workspace/README.md).

## Proposed visual contract

Candidate values for a production-style specimen, not claims about current implementation. Judge them at normal display scale with real long titles and Chinese text.

### Palette and materials

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Canvas | `#f4f5f8` | `#101218` | Neutral app background |
| Content | `#ffffff` | `#191c24` | Opaque reading and detail surfaces |
| Raised | `#ffffff` | `#222631` | Popovers/dialogs |
| Primary text | `#171923` | `#eceef4` | Titles, body, active controls |
| Secondary text | `#4d5366` | `#b3bac9` | Supporting content |
| Muted readable text | `#647084` | `#929bad` | Metadata; verify each actual background |
| Divider | `#e0e4ec` | `#343b49` | Quiet section separation, not the sole cue that a control exists |
| Atlas accent | `#365f48` | `#9ed2b3` | Primary action, links, focus, selected navigation |
| Selected wash | `#e8f0eb` | `#263d32` | Active rows/tabs |

Keep category hues separate from semantic statuses. State always has a label or symbol as well as color. Planned/Active/Completed/Abandoned remain small labeled dots. Branch hues stay stable and depth shades remain distinguishable: don't flatten all hex territories into the same pastel.

Recommend neutral surfaces plus restrained green, rather than a whole-app blue/violet rebrand. Codeviz keeps its blue/violet identity; shared neutrals, geometry and interactions establish the family resemblance. An isolated specimen can compare accents before choosing the final one.

Use translucency only for small floating map controls. Reading surfaces, content panels and menus stay opaque. Dark mode communicates depth with surface lightness and borders, not stronger black shadows. Supply opaque fallbacks for blur.

### Light, dark and system appearance

Dark mode is a first-class requirement for the entire refresh, alongside light mode. Provide a shared System / Light / Dark choice; follow OS changes in System mode and persist an explicit choice. All Atlas app windows, standalone views and embedded feature pages consume the same documented appearance contract. Theme must not vary accidentally by feature or host.

For the tile map, preserve hex cells, territory shapes, roads, node label/card composition, branch identity, depth hierarchy, camera, layout and visibility behavior. Adjust only the theme-dependent palette: canvas, territory lightness/saturation, road and boundary shades, label surface/text, and selection contrast. Dark mode uses distinguishable depth steps on a dark neutral canvas, not a simple inversion of light colors. Do not replace tiles with Codeviz's dotted node diagram, flatten territories into large pastel polygons, or add glows that obscure boundaries.

Use paired semantic tokens throughout headers, lists, reading surfaces, menus, dialogs, forms, statuses and agent controls. Preserve the original colors of captured images and PDF pages; style their surrounding viewer without applying an inversion filter to source content. Generated dashboard documents remain an explicit content boundary rather than inheriting arbitrary injected styling.

Acceptance requires reviewing the same representative screens in both themes, including selected/unselected branches, deep territories, hovered/focused/disabled controls, errors and long-form reading. Appearance changes must not alter layout, selection, scroll position or graph data. The current dark palette is a proposal; complete live dark-mode inspection remains part of the specimen gate.

### Type, geometry and motion

| Property | Proposed contract |
| --- | --- |
| Font | System/SF-style sans; system monospace for paths/code; no font download |
| Type | Page title 28/34 px at 650; pane title 20/28 at 600; section title 16/24 at 600; UI 15/22; reading 17/28; metadata 13/19 |
| Reading width | About 65–75 characters per line; tables/PDFs/images may be wider |
| Spacing | 4/8/12/16/24/32 px; content inset 24 px, compact pane inset 16 px |
| Controls | 40 px ordinary desktop row, 44 px touch target, normally 20 px icon; adjacent fields/selects/buttons share height |
| Corners | 8 px small field/chip, 10 px control, 14 px group/node, 18 px pane, 22 px dialog; full radius only for pills/dots |
| Borders | 1 px neutral where necessary; don't border each action inside a grouped toolbar |
| Elevation | None for ordinary lists/timelines; low for floating chrome, medium for menus, high for dialogs |
| Focus | Clear 2 px keyboard ring separate from selected styling; no permanent large outline from a mouse-selected tab |
| Motion | 120–160 ms feedback, 180–240 ms disclosures; reduced motion gives immediate state changes |

Validate actual app zoom/device scale before reducing controls based on enlarged screenshots. The 40/44 px sizes are product targets, not a claim WCAG requires 44 px for every desktop control. [W3C target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

### Icons and action hierarchy

One locally bundled outline vocabulary: 24-unit geometry, 2-unit rounded strokes, consistent optical weight. Retain existing icons that meet the contract; fill gaps from a reviewed Lucide-compatible subset. No remote icon/font dependency. Persisted semantic topic/dashboard icons remain curated; never ask an LLM to choose an icon during rendering.

| Meaning | Icon role | Behavior/presentation |
| --- | --- | --- |
| Dashboard, graph, projects, artifacts, planning, workspace | Panels, network, folder, library, checklist, split-pane | Same symbol in rail/menu/heading; expandable rail supplies names |
| Study | Open book | Frequent action may retain the label Study |
| Excerpts | Highlighter | Count where present; distinct from Notes and Discuss |
| Note / discussion | Note / message bubble | Different entry types and actions |
| Review later | Clock-plus → clock-check | Show existing Planning membership |
| Codebase | Folder-code | Open action; small adjacent chevron only for real additional options |
| Agent | Terminal | Start, Resume or Show label reflects real state |
| Sort | Ordered-lines / alphabetical | Tooltip names actual criterion and direction |
| Refresh / collapse / close | Rotate arrow / chevron / X | Separate meanings and hit targets |

One primary action, quiet secondary actions, and overflow for occasional/destructive operations. Never remove capabilities just to shorten a toolbar. Every icon-only control needs an accessible name, tooltip and recognizable state. Shared icon-link styling prevents download/open icons reverting to browser-default blue.

## Screen-by-screen plan

### Shell, graph and topic details

- Compact 60–64 px expandable destination rail; Dashboard top, Workspace bottom. Graph remains directly reachable. Preserve routes and remembered selections.
- Stable title/context area and compact utility group. Per-conversation model/effort remains independent even when presentation is shared.
- Preserve the current tile look, including hex geometry, territory layout, roads and node label/card composition. Keep branch hue/depth, zoom and granularity behavior. Change map shades only to suit light/dark themes and maintain contrast; no retiling, new diagram style or node redesign in this refresh.
- Group zoom/Fit together. Keep graph-owned Undo/Re-layout separate from pure view controls. Project branch-selection mode hides ordinary controls and retains selected-node pills.
- Keep graph/details split and expansion behavior; adopt Codeviz pane anatomy rather than copying its fixed 440 px width. Stable header/actions, local content navigation and independent scrolling. Mobile keeps its full-width sheet.
- Discuss explicitly reuses details. Do not add a third pane.

### Artifact Store and Workspace

- First migrate the existing portable artifact detail, and prove identical appearance in both actual hosts: actions, states, links, spacing and focus.
- Compact title/provenance header; labeled Study; grouped Excerpts, Discuss and Review later; secondary source/file/metadata actions; More for occasional maintenance/destruction. Validate grouping before hiding anything frequent.
- Search/filter/sort stay in the list column. Artifact-time/added-time toggle matches neighbor heights. Collection Excerpts stays beside Add artifact; detail Excerpts remains artifact-scoped.
- Soft selected-row wash and leading marker; fewer repeated row boxes. Pending Inbox captures still remain outside the saved store until Keep.
- Supplements show filename/type/preview/source/remove clearly. Errors sit near the failed action. Transcript discovery and enrichment remain nonblocking.

### Planning

- Align priorities, search and tasks as one visual workspace while retaining their distinct panels/scroll behavior.
- Expand only priorities through a small bottom-center affordance; reserve scrollbar space and animate height. Do not merge priorities and tasks into a shared scrolling panel.
- Labeled A/B/C/D groups use restrained color. Urgency, freshness and completion remain distinct.
- Flat task rows, stable drop targets, edge autoscroll, and a small assistant collapse control instead of a large floating square.

### Projects

- Flat title/objective/current-summary, compact state beside title and in list; no status-toggle row or session card.
- Preserve one connection, automatic Planned/Active rules, explicit Complete/Abandon, and final timeline source pills for existing artifacts.
- Keep Timeline / Context / Agent: significant deltas, curated scope, then connection/stats/live agent context.
- Clear Start/Resume/Show agent action; quiet export/revoke icons. Wrap session metadata legibly. Background checks must not replace an existing good summary with an empty placeholder.

### Dashboard

- Compact expandable bookmark rail and last-opened dashboard. Fixed header/rail; scroll tiles only.
- Shared tile action menus; external links remain external.
- Generated tile content is a separate document boundary. Share surrounding chrome without injecting shell CSS into arbitrary generated content.

### Study, notes and excerpts

- Opaque content-first reader, comfortable width, correct image proportions, selectable PDF text, creator chapters where available.
- Explicit primary/supplement source selection. Selection toolbar separates Highlight, Add note and Ask AI; existing highlights offer removal at the selection.
- Notes: note icon/editorial row. Discussions: bubble/reply activity. Excerpts: quote/source marker. Distinguish with structure and labels, not arbitrary color alone.
- Use shared frame controls while retaining Study ownership. Do not render all annotations as button-shaped cards.

### Settings, import, extension and mobile

- Consistent section navigation, forms, styled native-semantic checkboxes/switches, Escape/focus behavior. Keep appropriate OS file pickers.
- Import/review: restrained step header, clear draft state, compact photo order/sort, local errors; large drop zone only where upload is the actual task.
- Extension popup/progress/result pages share type/icon/message roles within smaller space. Preserve independent packaging and release versioning.
- Phone/iPad use the same roles with platform-appropriate navigation, safe areas and touch sizing; preserve read-only Planning. Do not compress desktop chrome onto a phone.

## Implementation boundaries

Propose a small public presentation module: `modules/presentation/README.md`, assets in `dist/presentation/`. No framework rewrite, new store or provider integration.

It owns semantic tokens, icons, control recipes and generic interaction behavior such as menus/focus return. Features retain actions, state, persistence, selection, routing and jobs. They supply labels/data/callbacks through documented interfaces.

Start with tokens, icon/button/link, toolbar, fields/select/check/switch, tabs, menus/dialogs and state messages. Extract source-pill, timeline and composer presentation only after identifying actual common markup in two consumers. Avoid a generic everything-panel abstraction.

Explicitly load shared assets in standalone documents and iframe hosts. Pass appearance through a documented shell contract, not parent-private DOM. Declare assets in `lib/assets.mjs`, packaging/release manifests and import-boundary checks. No shipped CDN styles/icons.

Migrate legacy global styles deliberately. Use explicit component classes/variants; remove superseded feature rules. If using CSS layers, move conflicting legacy rules into a defined layer or remove them: unlayered legacy CSS otherwise outranks the new layer.

Start Codeviz alignment with a versioned design specification/token mapping. Neither repository imports the other at runtime. A shared package is justified only when both actually consume it. This review does not change Codeviz or require coordinated releases.

## Delivery sequence and gates

| Phase | Work | Exit gate |
| --- | --- | --- |
| 1. Specimen | Controls/states plus realistic graph/detail, artifact/detail and project screens, light/dark/narrow | Agree on readable type, density, palette and action grouping using concrete screens |
| 2. Foundation + artifact pilot | Shared primitives and portable artifact detail | Identical controls in Store and Workspace production cascades; no default blue icon links or unequal heights |
| 3. Shell + graph | Rail, headers, utilities, pane frame, theme-aware map shades | Existing tile design preserved; stable routes/camera/zoom, two-panel behavior, selection mode and keyboard dismissal |
| 4. Daily workflows | Planning, Projects, Dashboard | Preserve scrolling, status rules, background work, remembered selection and flat project layout |
| 5. Reading + supporting views | Study, import, Settings, extension, then mobile pass | Reading, supplements, annotation distinctions and touch behavior remain comfortable |
| 6. Consolidation | Remove obsolete CSS/duplicate primitives; update contracts, screenshots and user guide | One visual language across all major views; no second permanent system; publish only when separately requested |

Use a local preview boundary while migrating, not a permanent old/new UI preference. Migrate complete surfaces individually. No storage migration is required for visual work.

## Verification plan

Use isolated fixtures with production stylesheet order. Never debug by refreshing the user's active Atlas window. Keep visual checks focused rather than building a broad browser workflow suite.

| Concern | Check |
| --- | --- |
| Drift | Small gallery of default/hover/focus/selected/disabled/loading/error states; shared artifact controls in both real hosts |
| Reading/accessibility | Actual composited contrast, keyboard focus/tooltips/names, 200% text/zoom, Chinese and long titles |
| Appearance | System/Light/Dark consistency across app windows and feature documents; paired light/dark map fixtures preserve geometry, branch identity and legible depth; no source-image/PDF inversion |
| Layout | Representative 1440/1024/narrow desktop and applicable 390 px mobile fixtures; fixed rail/header; no scrollbar width jump |
| Keyboard | Targeted Escape/focus tests: overlay, pane, selection; protect IME/input menus and drafts; do not implicitly cancel agent work |
| Actions | Split hit regions, sort state, Review later membership, link/button semantics, source-pill navigation |
| Workflow | Run affected existing route, last-selection, branch-selection, drag/autoscroll, background job, context-sync and read-only contracts |
| Performance | Realistic large map/list; pane changes do not repack tiles; blur stays on small chrome; reduced motion; no decorative loops |
| Distribution | Shared assets available across source, packaged desktop, snapshot and applicable extension document boundaries |

Reference screenshots plus human review are necessary. Tests protect behavior/ownership rather than repeating CSS values; a mock renderer alone cannot prove alignment or visual quality.

## Original planning review (before implementation)

Live Codeviz browser walkthrough, current source/commit verification, Atlas presentation ownership inspection, base-token contrast calculations, this updated proposal and an illustrative visual direction. No production UI, data, settings, versions or releases changed. Native Codeviz inspection, complete dark-mode rendering and an Atlas fixture walkthrough remain gates for implementation, not claimed completed tests.

The illustrative specimen was checked at 1024 px and 390 px browser widths. Artifact/Project/Graph navigation and the Project Agent tab worked; browser error logs were empty. Its JavaScript syntax, unique IDs and the proposal’s local reference paths were checked. These checks apply to the specimen only, not to production Atlas.

## Implementation checkpoint — 2026-12-09

Implemented as a UI/UX-only refresh, with no release/version bump or business-data migration:

- Added shared presentation tokens, focus/motion/control styling, outline icons and System/Light/Dark. Native choice persists across windows/backend origins; browser choice is local.
- Preserved the hex map geometry/roads/camera/selection and changed shades only. Added a compact expandable shell rail, moved search to the top row and placed the less-used graph selector underneath.
- Applied the common visual language to Store, Workspace/Inbox, Planning, Projects, Dashboard, Study, import/review, discussions and Settings. Portable artifact actions remain identical in both hosts.
- Replaced the large Settings stack with a compact sidebar/sheet, independent form scrolling and fixed save/cancel footer. Its form and Escape behavior are preserved.
- The extension's own UI and mobile reader/tiles use the same theme palette; they follow system appearance. Original PDFs, images and authored figure colors are preserved.

Codeviz reference was rechecked at the user's request: local `a90fc63` identifies 0.9.2, with UI changes in `0b36924`. GitHub's `desktop/package.json` also reports 0.9.2. Local/GitHub blobs match exactly for `web/style.css` (`56f41103dc4bf8ba59061cf664c14dea863de357`) and `web/index.html` (`b6fa9031ce196e7910a45347badcb98655f7c7be`). The sidebar Settings layout and paired palette are based on this current reference.

Checks use disposable libraries and disabled providers. Existing workflow tests cover priorities/gutters, imports/sorting, Projects context/closure/session behavior, Dashboard layout and Study selection. Additional native checks cover appearance persistence, embedded theme synchronization, unchanged SVG geometry, responsive shell, Settings and Escape. Existing UI fixtures also assert that dark app chrome has no opaque light backgrounds. The iOS simulator target compiles; physical-device, Windows and broad accessibility acceptance remain separate checks. This checkpoint is a local implementation, not a publication claim.

December 9 feedback refinement: wider top search; vertically centered right-edge navigation; a collapsed graph chooser below it; no horizontal rail overflow; transparent portable artifact details; equal-size connected-tile branding shared with Chrome; and non-persistent Graph card collision spacing. Tile geometry and storage contracts remain unchanged.
