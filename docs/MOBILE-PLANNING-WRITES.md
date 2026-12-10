# Mobile Planning: writing and assistant options

Status: deferred design, 2026-11-26. Only read-only Planning is implemented on iPhone/iPad. No mobile mutation queue, provider execution, assistant composer or merge operation is enabled.

## Requirements to preserve

The user wants to create tasks through the assistant on the phone, including source URLs and topic/artifact pills. A manual task form is not a replacement for that requirement. Planning belongs to one graph, with one continuous planning conversation; AI and Life remain independent. The Mac is currently the sole canonical writer. It is acceptable for queued work to wait until Atlas opens on the Mac.

New tasks must have permanent UUIDs, distinct from changing A1/B1/P1 display labels. Pending operations and chat references must bind UUIDs. Later messages about a pending task must depend on its creation rather than guess its eventual display number.

## Execution options

| Option | Phone experience | Mac unavailable | Tradeoffs |
| --- | --- | --- | --- |
| Mac executes a durable message/command queue | Compose a request with context pills; show pending state until the Mac runs the assistant | Request waits | Reuses desktop providers and internal-source access; no live assistant while Mac is off |
| Phone calls a supported provider; queues Planning mutations | Live conversation and proposed tasks; canonical changes await reconciliation | Conversation works only with reachable provider/tools | Requires mobile authentication, provider adapters and equivalent tool boundaries; Mac-only credentials/tools cannot be assumed portable |
| Always-on agent service | Live assistant and durable queue | Can execute independently | Adds hosting, authentication, cost and private-context exposure; not approved |
| Shared record-level multi-device persistence | Direct mobile records plus assistant execution on a chosen host | Local changes can sync later | Larger storage migration and conflict protocol; does not itself solve assistant execution |

The queue approach is the smallest eventual extension of the current single-writer architecture. It does not decide where the assistant runs: queued Mac execution and live mobile execution are separate choices. A custom provider might read internal URLs, but only if that provider is configured and reachable from the executing device/service. An inaccessible source must remain an explicit unresolved context item.

## Queue and reconciliation proposal

Use graph-scoped immutable requests with operation IDs, device IDs, target UUIDs, expected item versions, source references, dependencies and timestamps. Never sync whole-file replacements of planning.json from mobile. Start with one designated Mac processor; current local process locks are not multi-computer coordination.

When Atlas starts, scan queued requests for the opened graph, resume unfinished work, and periodically check while open. Acknowledge only after durable canonical changes. Record processed operation IDs with the affected mutation so crashes/retries cannot duplicate tasks. Multi-step assistant execution needs persisted progress and idempotent tool calls as well as message IDs. Cancellation and dependent queued operations need explicit outcomes.

A mobile-created task could appear locally with a Pending badge and provisional reference. Its permanent UUID survives acceptance; display labels may change after reconciliation. Plain queued assistant messages should not pretend a task has already been created before the assistant runs.

Non-conflicting creation can usually be accepted automatically, provided the graph still exists and any parent priority is valid. Existing-item edits must compare expected versions and current state. Deleted/closed parents, missing sources, changed tasks and duplicate submissions need explicit handling. Preserve context history; do not silently reopen or close items to satisfy a stale request.

## Manual merge question

A phone-side “apply locally” action would update a pending projection, not certify a canonical commit. If a user chooses “keep my change” for a conflict, queue a narrowly scoped resolution with the reviewed base version. The Mac still validates it against current data on its next run. Never implement force merge as replacing the Mac's Planning file. Distinguish Pending, Applied and Needs review without long explanatory UI text.

## Decisions still needed before implementation

- Must the assistant respond immediately while the Mac is off, or is queued conversation sufficient?
- Which providers can authenticate and run on mobile, especially the custom internal provider?
- Which operations may appear optimistically, and which require review?
- How should simultaneous phone/Mac messages join the single graph conversation?
- Is one designated Mac enough, or must several Macs process requests safely?

Do not enable any of these writes as part of the read-only tab. Resume this design when explicitly requested.
