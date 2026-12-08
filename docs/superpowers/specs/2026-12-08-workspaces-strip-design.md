# Workspaces Strip — design

Date: 2026-12-08
Status: approved in conversation, pending written review

## Goal

A personal Firefox extension that recreates Opera GX's workspaces: a slim strip on the
left side of the window with one icon per workspace, while tabs stay in the normal
horizontal tab bar on top. The tab bar shows only the tabs of the current workspace;
every other tab is hidden. It must import the user's existing Opera session
(a Tab Session Manager export: 545 tabs across 10 Opera workspaces) so the tabs land in
the right workspaces.

Target: regular Firefox (release channel), desktop. Not Chromium, not Firefox forks.

## Non-goals

- Syncing workspaces between computers.
- Firefox Containers / separate logins per workspace.
- Dragging a tab from the tab bar onto a strip icon (Firefox does not hand dropped tabs to extensions in a usable way).
- Other sidebar tools (bookmarks, history, web panels).
- Opera-style automatic Tab Islands.

## User-facing behavior

### The strip
- Shown in the extension's own sidebar panel. Firefox's own sidebar launcher is turned
  off by the user (Settings → General → Browser layout → untick "Show sidebar").
- A provided `userChrome.css` snippet narrows the sidebar to roughly 48 px and hides the
  sidebar header, so the result is a single slim column.
- Each workspace: a colored circle containing an emoji or a single letter.
  Hover tooltip: name and tab count. The current workspace is visually highlighted.
- Click: switch to that workspace.
- ➕ at the bottom: create a workspace (name prompt; default color and first-letter icon).
- Right-click a workspace: Rename, Change icon & color, Delete.
- Drag workspaces within the strip to reorder.

### Switching
- Shows the target workspace's tabs, activates its most recently used tab, hides all others.
- "Most recently used" is taken from Firefox's per-tab `lastAccessed` time, so it survives restarts.
- When leaving a workspace, its tabs are unloaded (discarded) to free memory. Setting:
  "Unload tabs when leaving a workspace", default on. Tabs playing audio are never
  unloaded, so music keeps playing from a hidden workspace (hidden tabs keep running).
- If the target workspace has no tabs, a New Tab is created in it.
- Activating a tab of another workspace by any route (Firefox's "List all tabs" menu,
  tab search, a notification, Ctrl+Tab) switches the window to that tab's workspace.
  Exception: see "Closing the last tab" below.

### Tabs
- Any new tab (including links opened from a page) joins the current workspace of its window.
- A tab moved to another window joins that window's current workspace.
- Tab context menu: "Move to workspace ▸ <list>". Moving does not switch the user's
  current workspace; the moved tab is hidden unless the target is the current workspace.
  If the moved tab was the active tab, the current workspace's most recently used other
  tab is activated first (or a New Tab is created if there is none).
- Closing a tab activates another tab of the same workspace (the extension keeps
  Firefox's "tab successor" pointed at the current workspace's most recently used tab).
- Closing the last tab of the current workspace creates a fresh New Tab in it and does
  not switch workspace, even though Firefox briefly activates some other tab. Detected
  in `tabs.onActivated`: `previousTabId` is undefined (the previous tab was closed) and
  the current workspace now has no tabs.
- A tab reopened with Ctrl+Shift+T returns to the workspace it was closed from: Firefox
  restores the tab's session values on undo-close, so its stored workspace comes back
  with it. (To confirm in testing; fallback is the current workspace.)
- Pinned tabs: Firefox cannot hide pinned tabs, so pinned tabs are visible in every
  workspace. They keep a workspace label but are never hidden.

### Keyboard
- Commands "Next workspace" and "Previous workspace". No default keys forced; the user
  assigns them in Firefox's "Manage Extension Shortcuts" page (defaults suggested:
  Alt+Shift+Down / Alt+Shift+Up).

### Windows
- The workspace list is global. Each window has its own "current workspace" and shows
  only that workspace's tabs. Two windows may show the same workspace; each window only
  shows its own tabs of that workspace.

### First run (no import)
- A workspace named "Main" is created and every existing tab is placed in it.

### Deleting a workspace
- Always at least one workspace remains (Delete is disabled on the last one).
- If the workspace has tabs, the user chooses: close them, or move them to another workspace.
- Deleting the current workspace first switches the window to the neighbouring workspace.

## Import (Tab Session Manager export)

Entry point: the extension's settings page → "Import Tab Session Manager file".

Input format (verified against the user's export): a JSON array of sessions. Each
session has `windows: { <windowId>: { <tabId>: Tab } }`. Each Tab has `url`, `title`,
`favIconUrl`, `index`, `pinned`, and, when exported from Opera, `workspaceId`
(number) and `workspaceName` (string).

Rules:
- All sessions in the file are imported (the user's file has one).
- Workspaces are created from distinct `workspaceName` values, ordered by numeric
  `workspaceId`. Tabs without workspace info go into a workspace named after the
  session ("Imported" if the name is empty).
- Same-named workspace already exists → tabs are added to it (no duplicate workspace).
- All tabs are opened in the current window, in original order (window by window, then
  by `index`), merged per workspace. The user's two Opera windows both used
  "Workspace 1" (19 + 19 different tabs) → one "Workspace 1" with 38 tabs.
- Tabs are created with `discarded: true` and their saved `title`, then labeled and
  hidden unless they belong to the window's current workspace.
- URLs Firefox refuses to open from an extension (`about:` privileged pages,
  `chrome:`, `opera:`, `file:`, `javascript:`, `data:`) are skipped and listed in the
  summary. Duplicate URLs are kept.
- New workspaces get colors from a fixed palette in order, and the first letter of the
  name as icon.
- Progress is shown while importing; the summary reads e.g.
  "545 tabs in 10 workspaces, 0 skipped".
- The importer remembers a fingerprint (session id + date) of each imported session and
  warns before importing the same one again.
- Invalid file (not JSON, or not Tab Session Manager shape) → clear error, nothing changes.

## Architecture

Manifest V2 WebExtension with a persistent background page (like Sidebery), plain
JavaScript (ES modules), no build step, no dependencies. MV2 because Firefox MV3
background scripts are non-persistent: they unload when idle, which would throw away the
in-memory tab model and force re-reading 545 tab values on every wake-up. Firefox fully
supports MV2. Minimum Firefox: 128.

Permissions: `tabs`, `tabHide`, `sessions`, `storage`, `menus`, `menus.overrideContext`.

Workspace editing (create, rename, icon & color, delete) happens in a small popup window
(`src/edit/`), because a 48 px sidebar has no room for forms. The strip's right-click
menu therefore has two items: "Edit…" (name, icon, color) and "Delete…".
Reordering: drag a workspace onto another to place it before that one.

### Data

`browser.storage.local`:
- `workspaces`: ordered array of `{ id, name, icon, color }`. `id` is a random string.
- `settings`: `{ unloadOnLeave: true }`.
- `importedSessions`: array of fingerprints.

Per tab, via `browser.sessions.setTabValue(tabId, "ws", workspaceId)`: the tab's
workspace. This survives restarts and session restore, and is the source of truth for
membership.

Per window, via `browser.sessions.setWindowValue(windowId, "ws", workspaceId)`: the
window's current workspace, so it survives restarts too. Window ids change across
restarts; window session values do not, so nothing window-related is kept in
`storage.local`.

### Units

- `src/lib/model.js` — pure functions, no `browser.*`: create/rename/reorder/delete
  workspaces in the array, choose the neighbour on delete, palette/icon defaults,
  pick the most recently used tab from a list.
- `src/lib/importer.js` — pure: parse and validate a Tab Session Manager export into a
  plan `{ workspaces: [{name, order}], tabs: [{url, title, workspaceName}], skipped: [...] }`.
- `src/background/store.js` — reads/writes `storage.local` and tab/window session values.
(File names below are refined in the implementation plan: the tab cache lives in
`src/background/state.js`, workspace operations in `src/background/ops.js`, the import
runner in `src/background/import-run.js`, the pure visibility/succession decisions in
`src/lib/visibility.js`, and the editor popup in `src/edit/`.)

- `src/background/tabs-cache.js` — in-memory model of every tab:
  `Map<tabId, { windowId, ws, hidden, pinned, audible, lastAccessed }>`, kept current
  from `tabs.onCreated/onRemoved/onAttached/onActivated` and `tabs.onUpdated` filtered to
  `hidden`, `pinned`, `audible`, `discarded`. All visibility decisions read from it; no
  per-tab async calls on the hot path.
- `src/background/visibility.js` — `applyVisibility(windowId)`: a synchronous pass over
  the cache producing two lists, then one batched `tabs.show(toShow)` followed by one
  batched `tabs.hide(toHide)`, sending only tabs whose state must change. Ids returned
  by `tabs.hide` are compared with the request; tabs Firefox refused (e.g. sharing
  camera/mic/screen) stay marked visible. Calls are coalesced with a short debounce
  (~30 ms) per window so event floods produce one pass.
- `src/background/switcher.js` — switching follows Sidebery's order: set the window's
  current workspace, activate the target tab (most recent `lastAccessed`, or create a
  New Tab if empty), and let the `onActivated` handler run `applyVisibility`. The active
  tab therefore never needs hiding. After the pass, the tabs of the workspace just left
  are discarded in one batched `tabs.discard` call (if enabled), skipping audible and
  pinned tabs. Requests are serialized per window; the latest wins.
- `src/background/succession.js` — after each activation, `tabs.moveInSuccession` points
  the active tab's successor at the current workspace's next most recent tab, so
  closing a tab stays inside the workspace.
- `src/background/events.js` — tab created/attached/removed/activated listeners, startup
  reconcile. A new tab reads its `ws` value first (present for undo-closed and
  session-restored tabs); only if absent does it join the window's current workspace.
  A new inactive tab whose workspace is not current is hidden right away.
- `src/background/menus.js` — "Move to workspace ▸" tab menu, rebuilt when workspaces change.
- `src/background/main.js` — wires everything; handles messages from the sidebar and
  settings page; keyboard commands.
- `src/sidebar/` — `sidebar.html/js/css`: renders the strip from state pushed by the
  background; sends user actions as messages. Contains no tab logic.
- `src/options/` — `options.html/js`: import UI with progress and summary, settings toggle.
- `userChrome/userChrome.css` + `userChrome/README.md` — slim sidebar instructions.

Message protocol (sidebar/options → background): `getState`, `switch`, `create`,
`rename`, `restyle`, `reorder`, `delete`, `import`. Background → sidebar:
`state` broadcast after any change.

### Startup reconcile

On background start (browser start, extension install/update/reload):
1. Tab and window events arriving before reconcile finishes are queued and replayed
   afterwards (Sidebery's `deferredEventHandling` pattern).
2. Load workspaces; if none, create "Main".
3. For each window: read its `ws` window value; if missing or unknown, use the first workspace.
4. Read every tab's `ws` value in parallel (`Promise.all` of `sessions.getTabValue`);
   missing or unknown → the window's current workspace (written back).
5. Build the cache, then apply visibility for every window (do not discard on startup).

Session restores that happen while the extension is already running (e.g. "Restore
previous session") arrive as a burst of `onCreated` events; each new tab reads its own
`ws` value, and the debounced visibility pass handles the burst in one go.

## Prior art: Sidebery

Studied Sidebery v5.7.0 (MIT, © 2018 mbnuqw), whose "hide tabs of inactive panels"
solves the same problem. Adopted ideas (reimplemented, no code copied): activate first
and hide from `onActivated`; one batched show then hide from an in-memory model,
sending only differences; per-tab data in `sessions` values; tab successor via
`moveInSuccession`; deferring events until the initial load finishes. Deliberately
different: we check `tabs.hide` results (Sidebery doesn't), skip audible tabs when
discarding, rely on restored session values for undo-close instead of title matching,
and do not reorder the tab strip to keep workspaces contiguous (hidden tabs make
interleaving invisible in a horizontal tab bar). If code is ever copied from Sidebery,
its MIT notice goes into a `THIRD_PARTY_NOTICES` file.

## Error handling

- Switch requests are serialized per window; last request wins.
- Tabs that cannot be hidden (pinned, sharing camera/mic/screen, closing) stay visible; no error shown.
- The active tab is never hidden: the target tab is activated before hiding.
- Messages for unknown workspace ids are ignored and the sidebar is re-sent fresh state.
- Import errors: parse/shape problems abort before any tab is created; per-tab create
  failures are added to the skipped list and do not stop the import.

## Testing

- Unit tests with Node's built-in runner (`node --test`), no dependencies:
  `model.js` and `importer.js`. Importer fixtures are synthetic files modelled on the
  real export (the real export contains private browsing data and is gitignored).
- Manual checklist in Firefox (temporary add-on via `about:debugging`):
  create/rename/recolor/reorder/delete; switch; new tab and link from page join current;
  move tab via menu; close a tab (stays in workspace); close last tab; Ctrl+Shift+T
  returns tab to its workspace; activate a hidden tab from "List all tabs" (switches
  workspace); audio keeps playing after leaving its workspace; pinned tab stays visible;
  two windows; restart
  Firefox and verify everything is restored; import a ~20-tab sample cut from the export;
  then the full 545-tab import.

## Distribution

- Development: temporary add-on in `about:debugging`.
- Permanent: sign as an unlisted (self-distributed) add-on through addons.mozilla.org
  and install the signed `.xpi`. Steps documented in the README when we get there.

## Known Firefox limitations accepted

- Pinned tabs show in all workspaces.
- First hide triggers Firefox's one-time "an extension is hiding tabs" notice.
- Hidden tabs remain reachable via Firefox's "List all tabs" menu.
