# When Atlas opened and Dreams never started

## How a slow graph could stop all scheduled work

A desktop launch timed out while opening its foreground graph. The desktop process and renderer were alive, but the scheduled wake handler, local intake endpoint and Chrome capture socket were missing. Other graphs with scheduled work had no way to start. The saved schedules remained intact.

The old launch sequence waited for the first graph before installing those services. A timeout after 30 seconds skipped all later setup. The original error confirmed the timeout. It did not identify which file was slow. A subsequent launch took over 40 seconds to open the foreground graph. With independent startup, a second graph began a scheduled Dream during that delay.

## Why a slow feature could delay the entire graph

The graph file was already read by the time Atlas began opening Discussions, Understanding, Inbox, Studies and other stores. Much of that work was asynchronous. It still shared the operating system file workers available to the Node process. After starting those reads, Atlas asked the same workers to check the local embedding installation and locate memory preferences. The server waited for those checks before accepting requests. When all the workers were waiting on unrelated files, the graph could not respond.

We reproduced the dependency in a temporary library. With one available file worker, a two-second delay opening Studies delayed the graph response to 2,041 ms. Moving the two local probes alongside the graph read brought that response to 13 ms under the same simulated condition. These figures measure an isolated HTTP response, not the time to draw a real library. A second test held four unrelated file opens indefinitely with the default worker pool. The previous server failed the four-second watchdog. The updated server returned the graph, layout and workspace while those reads remained blocked. The packaged Electron test also checked for visible graph nodes before releasing the blocked files.

The foreground worker still had feature files open late in startup. That is consistent with this failure mechanism. The original incident had no phase timings to identify a particular file. Future launches record local phase durations and a sanitized failure code. Time spent in the Graph data phase includes the graph read and the parallel local probes.

## Why existing tests missed this

The previous installed-app smoke test opened a small, fully local library. The scheduling tests started with an available host or simulated scheduling independently of the actual desktop launch. Those tests could all pass even if the first cloud-backed graph failed before the desktop registered the scheduled wake handler. The release check also accepted a process without checking the graph or clock. The test plan now covers these boundaries independently and exercises the packaged shell with a failed foreground launch.

## Which responsibilities belong together?

The window displays the graph. It can be hidden or replaced at any time. The desktop runs for the lifetime of the app and knows which library is selected. It can discover schedules on this computer and start the right graph without rendering it. Each graph process owns the writer lock and the services that read project history, reserve usage, publish memory and advance unread positions.

Concurrency already works across graphs and within a graph through a shared writer. The risk is two independent owners of one file. In a disposable library we opened two GraphStore objects on the same starting revision and added one different node through each. Both calls succeeded. Reopening the file showed only the second node. Each owner built its replacement file from its own cached copy. Atomic rename protects a file from a partial save but does not combine two edits.

The local writer lease dates to November 18, 2026. The repository includes tests for competing writers and shared storage aliases. The incident showed no evidence of a writer conflict.

Keep one writer per graph. A second Dream writer would need a transaction protocol with the existing project and memory stores. Running every graph inside the desktop process would put unrelated graphs and the wake timer at risk when one graph stalls. Moving scheduling into a renderer would also couple it to navigation and window visibility. The smaller change is to make the desktop responsible for keeping graph services available. Only the graph decides whether a project can run. A future standalone memory host can supply the same clock, evidence sources and persistence boundaries without Atlas windows.

## What now recovers

* The desktop installs schedule discovery, wake and power handlers independently of opening windows. A graph with a due schedule can start in the background while another graph is opening. Calls for the same graph share one startup promise.
* The first recovery build retried every startup failure with increasing delays. This could repeatedly relaunch a graph whose data needed repair. The revised policy retries only a busy resource, a temporary resource shortage or a competing local lease. One additional attempt after 15 seconds allows the 10-second stale lease to expire. A further failure, timeout, invalid data, permission denial or unknown error suspends automatic opening for this graph. An explicit open can try again. Regular schedule discovery skips suspended graphs.
* An unexpected exit evicts only that process. If the replacement exits again within five minutes the desktop pauses recovery. The desktop asks before replacing an existing editor, so the user can copy unsaved work. Intentional shutdown does not trigger crash recovery.
* The graph checks schedules as soon as the project index is ready, even if restoring agent connections is still waiting on the artifact catalog. Temporary index I/O errors get bounded retries. Invalid project records remain errors.
* The scheduler rechecks missed starts until the configured local deadline. By default a missed 2 AM start expires at 5 AM. Readiness, ten minutes of quiet, power, provider, access, pause and usage rules still apply. A stale writer lock must expire before a replacement writer can start. Atlas must be running and able to access the library.
* A slot that never started is different from a paid call with an uncertain outcome. Reopening a graph does not clear a reservation or automatically replay an interrupted paid request. Use the recorded history and resume controls when a run requires review. A completed slot is not submitted twice.

## Other places checked

The same launch sequence gated Chrome capture, local intake and update checks. They now start independently. Failures during window restoration and Settings restarts no longer skip the remaining windows. Activity indicators query ready workers so opening another graph cannot block the result. A crashed worker previously stayed in the session cache, causing every later discovery pass to skip it. A delayed exit from an old session cannot evict its replacement.

A clock check can take as long as a scheduled job. A live process that hangs indefinitely after becoming ready is still a limitation. A timer alone cannot distinguish a stalled write from a long model call. Killing that process automatically could interrupt publication. Persistently inaccessible libraries, invalid indexes and ambiguous paid requests need separate diagnosis.

## Verification and future review

The desktop writes a local runtime-health.json under its application support directory. Match the current PID and library and graph IDs. A ready backend with a pending clock is insufficient. Checking means a writable clock has entered a check. The scannedAt timestamp means a schedule pass returned. Neither proves a memory change. Verify a specific job in Dream history and check the saved slot and unread position.

The isolated Electron recovery test forces the first graph launch to fail, checks that intake started and verifies a second scheduled graph can scan without a window while the first graph is down. It waits for foreground recovery, terminates the worker, and verifies both a fresh scan and a working window connection after reacquiring the lock. A separate fixture advances local time from before 2 AM to 8 AM with a 9 AM deadline and restarts the scheduler twice. It must issue exactly one simulated provider call. A release also checks the installed PID against the selected graph and all graphs needed for saved schedules at launch.

For a future independent reviewer, give the reviewer a failure scenario and an observable user outcome. Ask them to find a way the install can pass while a job is missed. Have them independently derive the expected graphs, interrupt startup, verify that a sibling can progress, and compare the final ledger with the expected provider calls. The reviewer should distinguish opening the app, checking a schedule, dispatching a job and publishing a result.
