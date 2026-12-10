# Save to Atlas from iPhone

The desktop collector and Workspace Inbox are implemented. The iPhone side uses Apple Shortcuts with one-time manual configuration. A signed downloadable Shortcut and phone end-to-end verification are not supplied yet.

## Set up once
1. Open the target graph; collection starts automatically and creates its intake folder. Settings → Library → Share from iPhone shows its full path. On iPhone the same folder is under **iCloud Drive → Agents → Atlas → Data → Inbox → AI--11111111** (or the name shown for your graph). Wait for iCloud to sync it.
2. On iPhone, create a Shortcut named **Save to Atlas**. In its details enable **Show in Share Sheet**; accept **URLs** and **Safari web pages**.
3. Add **Get URLs from Input**, using **Shortcut Input**. Add **Repeat with Each** URL, to handle multiple links independently.
4. Inside Repeat, add **Current Date**, then **Format Date**, Custom format `yyyyMMdd-HHmmss-SSS`. Add **Random Number** (100000 through 999999). These make unique filenames without asking you to name anything.
5. Add **Text** containing only **Repeat Item** (the URL). Add **Set Name** to that Text. Set its name using the Format Date and Random Number variables: `[Formatted Date]-[Random Number].atlas.txt`.
6. Add **Save File** with the renamed Text as input. Select the graph's iCloud folder from step 1 **once**. Expand the action options and turn **Ask Where to Save OFF**, **Overwrite If File Exists OFF**. Keep these actions inside Repeat. Do not use “Ask Each Time” for the folder or filename.
7. Save the Shortcut. First use may request Apple privacy/access permission; grant the intended folder access.

## Everyday use
Open a page or post → Share → **Save to Atlas**. No Save to Files step, filename entry, or folder selection each time. The shortcut stores a tiny link file automatically; desktop Atlas fetches and preserves content using its configured provider/source credentials.

Atlas checks about every five minutes while running. Open the destination graph once after launching Atlas. Opening Workspace Inbox or using its queue refresh button checks immediately. iCloud sync itself may take longer. Successfully captured links are removed from the transport folder after the review receipt is saved. Review them in Workspace Inbox, link them to topics in the usual artifact view, then accept; discard moves the saved artifact to Trash. Failed sources stay in the intake folder for retry, with an error in Inbox.

This version handles URLs only. It does not bypass a paywall, retrieve private phone cookies, save raw audio/video, or wake a closed desktop app. Collection should be enabled on one desktop at a time. Each graph has its own fixed folder; create another Shortcut for another graph if needed. Different provider/source credentials remain installation-local.

## Verification still needed on your phone
Share one URL; confirm it reaches this folder, appears in Inbox, and disappears from transport after save. Then share a second URL to confirm no folder picker appears. Desktop tests cover capture, retry and cleanup using isolated fixtures; they cannot verify iOS permissions or real iCloud delivery.
