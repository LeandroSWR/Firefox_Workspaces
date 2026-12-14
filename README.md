# Workspaces Strip

Opera-style workspaces for Firefox: a slim strip of workspace icons on the left, and the
normal tab bar on top showing only the current workspace's tabs.

![The workspace strip next to the tab bar](store/screenshots/1-workspaces-strip.png)

<p>
  <img src="store/screenshots/4-tab-search.png" alt="Searching tabs across workspaces" width="32%" />
  <img src="store/screenshots/2-workspace-editor.png" alt="Editing a workspace" width="32%" />
  <img src="store/screenshots/3-options.png" alt="The options page" width="32%" />
</p>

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

Alt+Shift+Down / Alt+Shift+Up switch to the next / previous workspace. Change them in `about:addons` → ⚙ → **Manage Extension Shortcuts**.

## Search tabs

The 🔍 button under the gear in the strip opens a small search window. Type to
search every tab in every workspace and window by title or address; every word must match. Click
a workspace tile at the top to search only that workspace, and click it again for all of them.
↑/↓ and Enter (or a click) jump to the tab and its workspace. With an empty box it lists your
most recent tabs. Esc or clicking elsewhere closes it.

## Tab unloading

Options → **Tab Unloading** frees memory in two ways. **Unload tabs when leaving a workspace**
unloads a workspace's tabs the moment you switch away. **Unload tabs in other workspaces after N
minutes** waits instead: the time counts from when you left the workspace, so if you switch back
sooner everything is still loaded (turn the first option off for this). The slider covers 0–60;
type any number in the box; 0 is off. **Also unload idle tabs in the current workspace** applies
the same limit to tabs you haven't looked at in the workspace you're in, and **Also unload
pinned tabs** includes pinned ones. The tab you're looking at is never unloaded.

To keep something loaded either way: tabs playing audio are kept by default (**Keep tabs playing
audio loaded**), and you can right-click a tab → **Keep this tab loaded**, tick **Keep
tabs loaded** in a workspace's editor, or list sites in Options (a site covers its subdomains).
Firefox itself may still unload tabs when memory runs low.

## Import from Opera (Tab Session Manager)

`about:addons` → Workspaces Strip → **Options** → pick the `.json` export.

## Backup and restore

Options (the gear at the top of the strip) → **Export backup** saves every workspace (name, icon, colors), its tabs and the settings to `workspaces-strip-backup-<date>.json`. **Restore from backup…** matches workspaces by id, then by name, creates the missing ones, and reopens tabs unloaded. Tabs already open in their workspace are skipped, so restoring twice doesn't duplicate anything. Backups contain your tab addresses: keep them private.

## Roadmap

Planned, not built yet:

**Next up**
- **Container per workspace:** give each workspace a Firefox container, so its new tabs open there and keep their own cookies and logins (for example, different accounts in "Work" and "Personal"). On hold: Firefox only allows the container permission as a required one, which would turn on Firefox's container menus for every user. Waiting for [bug 1386673](https://bugzilla.mozilla.org/show_bug.cgi?id=1386673) to make it optional.

**Nice to have**
- **Site rules:** send sites to a workspace automatically (e.g. youtube.com always opens in "Music").
- **More shortcuts:** jump straight to workspace 1–9 (next/previous already exist).
- **Scroll to switch:** optionally switch workspaces with the mouse wheel over the strip.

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
