# Workspaces Strip

Opera-style workspaces for Firefox: a slim strip of workspace icons on the left, and the
normal tab bar on top showing only the current workspace's tabs.

## Develop

- Tests: `npm test` (Node 22+, no dependencies).
- Load in Firefox: `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** →
  `src/manifest.json`. Temporary add-ons are removed when Firefox closes.
- Background console: **Inspect** on the add-on; `wsDebug` exposes state and helpers.

## Slim strip setup

1. Settings → General → Browser layout: keep **Horizontal tabs**, untick **Show sidebar**
   (Firefox's own icon strip).
2. `about:config` → `toolkit.legacyUserProfileCustomizations.stylesheets` → `true`.
3. `about:support` → Profile Folder → **Open Folder**. Create a `chrome` folder there and
   copy `userChrome/userChrome.css` into it (append if you already have one).
4. Restart Firefox, open the Workspaces sidebar (toolbar icon or View → Sidebar).

If the sidebar isn't narrowed, Firefox may have renamed its sidebar elements: open the
Browser Toolbox (Ctrl+Alt+Shift+I), inspect the sidebar, and adjust the selectors.

## Shortcuts

Alt+Shift+Down / Alt+Shift+Up switch to the next / previous workspace. Change them in
`about:addons` → ⚙ → **Manage Extension Shortcuts**.

## Import from Opera (Tab Session Manager)

`about:addons` → Workspaces Strip → **Options** → pick the `.json` export.

## Backup and restore

Options (the gear at the top of the strip) → **Export backup** saves every workspace (name, icon, colors), its tabs and the settings to `workspaces-strip-backup-<date>.json`. **Restore from backup…** matches workspaces by id, then by name, creates the missing ones, and reopens tabs unloaded. Tabs already open in their workspace are skipped, so restoring twice doesn't duplicate anything. Backups contain your tab addresses: keep them private.

## Roadmap

Planned, not built yet:

**Next up**
- **Container per workspace:** give each workspace a Firefox container, so its new tabs open there and keep their own cookies and logins (for example, different accounts in "Work" and "Personal").
- **Search all tabs:** a quick switcher, opened with a shortcut, that searches every tab in every workspace and jumps to the right workspace and tab.

**Nice to have**
- **Site rules:** send sites to a workspace automatically (e.g. youtube.com always opens in "Music").
- **Unload when idle:** besides unloading on leaving a workspace, unload tabs not viewed for a set number of minutes.
- **More shortcuts:** jump straight to workspace 1–9 (next/previous already exist).
- **Scroll to switch:** optionally switch workspaces with the mouse wheel over the strip.
- **Toolbar button:** show the current workspace and switch from it when the sidebar is closed.

**Strip options**
- Compact or large tile size.
- Dividers to group workspaces.
- Choose whether pinned tabs show in every workspace or belong to one.

## Permanent install (self-signed)

Firefox only keeps signed add-ons installed. Mozilla signs private add-ons for free:

1. Zip the **contents** of `src/` (manifest.json at the zip root).
2. https://addons.mozilla.org/developers/ → **Submit a New Add-on** → **On your own**
   (unlisted) → upload the zip. Signing is automatic and usually takes minutes.
3. Download the signed `.xpi` and open it in Firefox to install.
4. For each update, bump `version` in `src/manifest.json` and repeat.

## Credits

Tab-hiding approach informed by Sidebery (MIT, © 2018 mbnuqw). No Sidebery code is included.
Workspace icons from [Lucide](https://lucide.dev) (ISC); emoji names from Unicode's emoji data.
See `THIRD_PARTY_NOTICES.md`.

To refresh the emoji list: replace `tools/emoji-test.txt` and run `npm run build:emoji`.
