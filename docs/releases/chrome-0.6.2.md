# Save to Atlas 0.6.2

Fixes scrolling screenshot capture failing with “Value is unserializable.” This also fixes the same failure when scrolling capture is used as the Google export fallback.

- All 44 extension tests pass, including JSON-safe script arguments across capture paths.
- Chromium fixture verifies stitched image pixels, dimensions and original scroll-position restoration.
- No new permissions or Atlas desktop update required.

Download and unzip `atlas-chrome-capture-0.6.2.zip`, then load its folder using **Load unpacked** at `chrome://extensions`. If Chrome still points to an older versioned folder, select this new folder; reloading the old folder will not update it. The extension identity is unchanged.
