# Workspaces Strip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A personal Firefox extension that gives Opera-style workspaces: a slim sidebar strip of workspace icons, with the normal top tab bar showing only the current workspace's tabs, plus import of a Tab Session Manager export.

**Architecture:** Pure logic (workspace list operations, import parsing, visibility/succession decisions) lives in `src/lib/` and is unit-tested with Node. A persistent MV2 background page keeps an in-memory model of all tabs, stores each tab's workspace with `browser.sessions.setTabValue`, and hides/shows tabs in batched calls. The sidebar strip, the editor popup and the options page are thin UIs that talk to the background by `runtime.sendMessage`.

**Tech Stack:** Firefox WebExtensions (Manifest V2, persistent background page), plain JavaScript ES modules, no build step, no dependencies. Tests: Node 22 built-in runner (`node --test`).

Spec: `docs/superpowers/specs/2026-12-08-workspaces-strip-design.md`

## Global Constraints

- Target: regular Firefox desktop, `strict_min_version` `128.0`. Not Chromium, not forks.
- `manifest_version: 2`, background `"page"` (persistent). No MV3.
- Extension id: `workspaces-strip@bport.local`.
- Permissions exactly: `tabs`, `tabHide`, `sessions`, `storage`, `menus`, `menus.overrideContext`.
- No npm dependencies, no bundler. Code in `src/` loads directly in Firefox.
- Tab workspace is stored under session key `"ws"` (tab value); window's current workspace under session key `"ws"` (window value).
- `storage.local` keys: `workspaces`, `settings` (`{ unloadOnLeave: true }` default), `importedSessions`.
- The real Opera export (`tab session manager*.json`) contains private browsing data: never commit it, never copy it into `tests/`. Tests use synthetic fixtures.
- No code is copied from Sidebery; ideas only (see spec "Prior art").
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

```
package.json                     test script only
src/manifest.json
src/icons/strip.svg
src/lib/model.js                 pure: workspace list ops, defaults, pickMostRecent
src/lib/importer.js              pure: parse + plan a Tab Session Manager import
src/lib/visibility.js            pure: show/hide plan, discard candidates, successor choice
src/background/background.html   loads main.js as a module
src/background/store.js          storage.local + sessions tab/window values
src/background/state.js          in-memory model: workspaces, settings, tabs, windows; notifyChanged
src/background/visibility.js     applyVisibility / scheduleVisibility (batched show/hide)
src/background/succession.js     keep Firefox's tab successor inside the workspace
src/background/switcher.js       setCurrent, switchTo, moveTabsTo
src/background/events.js         reconcile at startup; tab/window event handlers
src/background/menus.js          "Move to workspace" tab menu; sidebar context menu items
src/background/ops.js            create / update / reorder / delete workspaces; open editor
src/background/import-run.js     run an import plan against the browser
src/background/main.js           init, deferred event wiring, message handling, commands
src/sidebar/sidebar.html|css|js  the strip
src/edit/edit.html|css|js        popup: create / edit / delete a workspace
src/options/options.html|css|js  settings + import
userChrome/userChrome.css        slim sidebar
README.md                        install, test, userChrome, signing
tests/model.test.js
tests/importer.test.js
tests/visibility.test.js
tests/fixtures/tsm-sample.json   synthetic export
```

---

### Task 1: Project setup and workspace model

**Files:**
- Create: `package.json`
- Create: `src/lib/model.js`
- Test: `tests/model.test.js`

**Interfaces:**
- Produces (all exported from `src/lib/model.js`):
  - `PALETTE: string[]` (10 hex colors)
  - `makeId(): string` → `"ws-…"`
  - `defaultIcon(name: string): string` → first character upper-cased, `"?"` if empty
  - `createWorkspace(list, name, id = makeId()): Workspace[]` (appends `{id, name, icon, color}`)
  - `updateWorkspace(list, id, { name?, icon?, color? }): Workspace[]`
  - `moveWorkspaceBefore(list, id, beforeId | null): Workspace[]`
  - `deleteWorkspace(list, id): Workspace[]` (throws `Error` if it would leave zero)
  - `neighbourOf(list, id): string | null`
  - `stepWorkspace(list, id, delta): string | null` (wraps around)
  - `pickMostRecent(tabs: {lastAccessed?}[]): tab | null`
  - `isKnown(list, id): boolean`
  - `Workspace = { id: string, name: string, icon: string, color: string }`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "workspaces-strip",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test \"tests/*.test.js\""
  }
}
```

- [ ] **Step 2: Write the failing tests** — `tests/model.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PALETTE, makeId, defaultIcon, createWorkspace, updateWorkspace,
  moveWorkspaceBefore, deleteWorkspace, neighbourOf, stepWorkspace,
  pickMostRecent, isKnown,
} from '../src/lib/model.js';

const three = () => [
  { id: 'a', name: 'A', icon: 'A', color: PALETTE[0] },
  { id: 'b', name: 'B', icon: 'B', color: PALETTE[1] },
  { id: 'c', name: 'C', icon: 'C', color: PALETTE[2] },
];

test('makeId returns distinct ws- ids', () => {
  const a = makeId(); const b = makeId();
  assert.match(a, /^ws-/);
  assert.notEqual(a, b);
});

test('defaultIcon takes the first character, upper-cased', () => {
  assert.equal(defaultIcon('music'), 'M');
  assert.equal(defaultIcon('  plex'), 'P');
  assert.equal(defaultIcon(''), '?');
  assert.equal(defaultIcon('🎵 Music'), '🎵');
});

test('createWorkspace appends with palette color by position and default icon', () => {
  const list = createWorkspace([], 'Study', 'x1');
  assert.deepEqual(list, [{ id: 'x1', name: 'Study', icon: 'S', color: PALETTE[0] }]);
  const two = createWorkspace(list, '  ', 'x2');
  assert.equal(two[1].name, 'Workspace');
  assert.equal(two[1].color, PALETTE[1]);
});

test('createWorkspace does not mutate the input', () => {
  const list = three();
  createWorkspace(list, 'D', 'd');
  assert.equal(list.length, 3);
});

test('updateWorkspace changes valid fields and ignores invalid ones', () => {
  let list = updateWorkspace(three(), 'b', { name: ' Bee ', icon: '🐝', color: '#123abc' });
  assert.deepEqual(list[1], { id: 'b', name: 'Bee', icon: '🐝', color: '#123abc' });
  list = updateWorkspace(list, 'b', { name: '  ', icon: '', color: 'red' });
  assert.deepEqual(list[1], { id: 'b', name: 'Bee', icon: '🐝', color: '#123abc' });
});

test('moveWorkspaceBefore places the item before the target, or at the end', () => {
  const ids = (l) => l.map((w) => w.id).join('');
  assert.equal(ids(moveWorkspaceBefore(three(), 'c', 'a')), 'cab');
  assert.equal(ids(moveWorkspaceBefore(three(), 'a', 'c')), 'bac');
  assert.equal(ids(moveWorkspaceBefore(three(), 'a', null)), 'bca');
  assert.equal(ids(moveWorkspaceBefore(three(), 'zz', 'a')), 'abc');
});

test('deleteWorkspace removes, but never the last one', () => {
  assert.deepEqual(deleteWorkspace(three(), 'b').map((w) => w.id), ['a', 'c']);
  assert.throws(() => deleteWorkspace([three()[0]], 'a'), /last workspace/);
});

test('neighbourOf prefers the next workspace, else the previous', () => {
  assert.equal(neighbourOf(three(), 'a'), 'b');
  assert.equal(neighbourOf(three(), 'c'), 'b');
  assert.equal(neighbourOf([three()[0]], 'a'), null);
  assert.equal(neighbourOf(three(), 'zz'), null);
});

test('stepWorkspace wraps in both directions', () => {
  assert.equal(stepWorkspace(three(), 'c', 1), 'a');
  assert.equal(stepWorkspace(three(), 'a', -1), 'c');
  assert.equal(stepWorkspace(three(), 'b', 1), 'c');
  assert.equal(stepWorkspace([], 'a', 1), null);
});

test('pickMostRecent returns the tab with the highest lastAccessed', () => {
  assert.equal(pickMostRecent([]), null);
  const tabs = [{ id: 1, lastAccessed: 5 }, { id: 2, lastAccessed: 9 }, { id: 3 }];
  assert.equal(pickMostRecent(tabs).id, 2);
});

test('isKnown', () => {
  assert.equal(isKnown(three(), 'b'), true);
  assert.equal(isKnown(three(), undefined), false);
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module ... src/lib/model.js`.

- [ ] **Step 4: Implement** — `src/lib/model.js`

```js
// Pure workspace-list operations. No browser APIs here: unit-tested with node --test.

export const PALETTE = [
  '#e5484d', '#f76b15', '#ffc53d', '#46a758', '#12a594',
  '#0090ff', '#6e56cf', '#d6409f', '#8d8d8d', '#a18072',
];

const HEX = /^#[0-9a-f]{6}$/i;

export function makeId() {
  return 'ws-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

export function defaultIcon(name) {
  const first = Array.from((name || '').trim())[0];
  return first ? first.toUpperCase() : '?';
}

export function createWorkspace(list, name, id = makeId()) {
  const clean = (name || '').trim() || 'Workspace';
  const ws = { id, name: clean, icon: defaultIcon(clean), color: PALETTE[list.length % PALETTE.length] };
  return [...list, ws];
}

export function updateWorkspace(list, id, { name, icon, color } = {}) {
  return list.map((w) => {
    if (w.id !== id) return w;
    const n = (name || '').trim();
    const i = (icon || '').trim();
    return {
      ...w,
      name: n || w.name,
      icon: i || w.icon,
      color: HEX.test(color || '') ? color : w.color,
    };
  });
}

export function moveWorkspaceBefore(list, id, beforeId) {
  const moving = list.find((w) => w.id === id);
  if (!moving || id === beforeId) return list;
  const rest = list.filter((w) => w.id !== id);
  const at = beforeId == null ? -1 : rest.findIndex((w) => w.id === beforeId);
  if (at < 0) return [...rest, moving];
  return [...rest.slice(0, at), moving, ...rest.slice(at)];
}

export function deleteWorkspace(list, id) {
  if (list.length <= 1) throw new Error('Cannot delete the last workspace');
  return list.filter((w) => w.id !== id);
}

export function neighbourOf(list, id) {
  const i = list.findIndex((w) => w.id === id);
  if (i < 0 || list.length < 2) return null;
  return (i < list.length - 1 ? list[i + 1] : list[i - 1]).id;
}

export function stepWorkspace(list, id, delta) {
  if (!list.length) return null;
  const i = Math.max(0, list.findIndex((w) => w.id === id));
  const n = list.length;
  return list[(((i + delta) % n) + n) % n].id;
}

export function pickMostRecent(tabs) {
  let best = null;
  for (const t of tabs) {
    if (!best || (t.lastAccessed || 0) > (best.lastAccessed || 0)) best = t;
  }
  return best;
}

export function isKnown(list, id) {
  return list.some((w) => w.id === id);
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all 11 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json src/lib/model.js tests/model.test.js
git commit -m "feat: workspace list model with tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Tab Session Manager importer (pure)

**Files:**
- Create: `src/lib/importer.js`
- Create: `tests/fixtures/tsm-sample.json`
- Test: `tests/importer.test.js`

**Interfaces:**
- Produces (from `src/lib/importer.js`):
  - `class ImportError extends Error`
  - `isOpenable(url): boolean`
  - `parseTsmExport(text: string): Session[]` — throws `ImportError`
  - `buildImportPlan(sessions): { workspaces: string[], tabs: {url, title, workspaceName}[], skipped: {url, title, workspaceName}[], fingerprints: string[] }`

- [ ] **Step 1: Create the synthetic fixture** — `tests/fixtures/tsm-sample.json`

```json
[
  {
    "name": "Sample export",
    "date": 1765171948000,
    "id": "sess-1",
    "tabsNumber": 7,
    "windowsNumber": 2,
    "windows": {
      "11": {
        "101": { "index": 1, "url": "https://example.com/a2", "title": "A2", "workspaceId": 0, "workspaceName": "Workspace 1" },
        "100": { "index": 0, "url": "https://example.com/a1", "title": "A1", "workspaceId": 0, "workspaceName": "Workspace 1" }
      },
      "22": {
        "200": { "index": 0, "url": "https://music.example/1", "title": "M1", "workspaceId": 4, "workspaceName": "Music" },
        "201": { "index": 1, "url": "https://tiktok.example/1", "title": "T1", "workspaceId": 1, "workspaceName": "TikTok" },
        "202": { "index": 2, "url": "https://example.com/b1", "title": "B1", "workspaceId": 0, "workspaceName": "Workspace 1" },
        "203": { "index": 3, "url": "about:config", "title": "Config", "workspaceId": 4, "workspaceName": "Music" },
        "204": { "index": 4, "url": "https://plain.example/", "title": "Plain" }
      }
    }
  }
]
```

- [ ] **Step 2: Write the failing tests** — `tests/importer.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ImportError, isOpenable, parseTsmExport, buildImportPlan } from '../src/lib/importer.js';

const sample = readFileSync(new URL('./fixtures/tsm-sample.json', import.meta.url), 'utf8');

test('isOpenable allows web pages and about:blank, blocks privileged schemes', () => {
  assert.equal(isOpenable('https://a.example/'), true);
  assert.equal(isOpenable('http://a.example/'), true);
  assert.equal(isOpenable('about:blank'), true);
  for (const u of ['about:config', 'chrome://settings', 'opera://flags', 'file:///C:/x', 'javascript:alert(1)', 'data:text/html,x', '', undefined]) {
    assert.equal(isOpenable(u), false, String(u));
  }
});

test('parseTsmExport rejects non-JSON and wrong shapes', () => {
  assert.throws(() => parseTsmExport('not json'), ImportError);
  assert.throws(() => parseTsmExport('[]'), ImportError);
  assert.throws(() => parseTsmExport('[{"foo":1}]'), ImportError);
});

test('parseTsmExport accepts an array or a single session object', () => {
  assert.equal(parseTsmExport(sample).length, 1);
  const single = JSON.stringify(JSON.parse(sample)[0]);
  assert.equal(parseTsmExport(single).length, 1);
});

test('workspaces are ordered by Opera workspaceId, session-name fallback last', () => {
  const plan = buildImportPlan(parseTsmExport(sample));
  assert.deepEqual(plan.workspaces, ['Workspace 1', 'TikTok', 'Music', 'Sample export']);
});

test('tabs are grouped by workspace, keeping window then index order; windows merge', () => {
  const plan = buildImportPlan(parseTsmExport(sample));
  assert.deepEqual(plan.tabs.map((t) => t.title), ['A1', 'A2', 'B1', 'T1', 'M1', 'Plain']);
  assert.deepEqual(plan.tabs[0], { url: 'https://example.com/a1', title: 'A1', workspaceName: 'Workspace 1' });
});

test('privileged URLs are skipped and reported', () => {
  const plan = buildImportPlan(parseTsmExport(sample));
  assert.deepEqual(plan.skipped, [{ url: 'about:config', title: 'Config', workspaceName: 'Music' }]);
});

test('fingerprint is session id and date', () => {
  const plan = buildImportPlan(parseTsmExport(sample));
  assert.deepEqual(plan.fingerprints, ['sess-1|1765171948000']);
});

test('a session with an empty name falls back to "Imported"', () => {
  const plan = buildImportPlan([{ name: '', windows: { 1: { 1: { index: 0, url: 'https://x.example/', title: 'X' } } } }]);
  assert.deepEqual(plan.workspaces, ['Imported']);
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: importer tests FAIL — module not found. Model tests still pass.

- [ ] **Step 4: Implement** — `src/lib/importer.js`

```js
// Pure parsing of Tab Session Manager exports into an import plan.

export class ImportError extends Error {}

const BLOCKED = /^(about|chrome|opera|file|javascript|data|view-source|resource|moz-extension|chrome-extension|edge|vivaldi|brave):/i;

export function isOpenable(url) {
  if (typeof url !== 'string' || !url) return false;
  if (url === 'about:blank') return true;
  return !BLOCKED.test(url);
}

export function parseTsmExport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError('This file is not valid JSON.');
  }
  const sessions = Array.isArray(data) ? data : [data];
  const valid = sessions.filter((s) => s && typeof s === 'object' && s.windows && typeof s.windows === 'object');
  if (!valid.length) {
    throw new ImportError('This is not a Tab Session Manager export (no sessions with windows found).');
  }
  return valid;
}

export function buildImportPlan(sessions) {
  const order = new Map(); // workspace name -> { minId, firstSeen }
  const rows = [];
  const skipped = [];
  let seq = 0;

  for (const session of sessions) {
    const fallback = (typeof session.name === 'string' && session.name.trim()) || 'Imported';
    for (const win of Object.values(session.windows)) {
      if (!win || typeof win !== 'object') continue;
      const tabs = Object.values(win)
        .filter((t) => t && typeof t === 'object')
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      for (const tab of tabs) {
        const hasWs = typeof tab.workspaceName === 'string' && tab.workspaceName.trim() !== '';
        const name = hasWs ? tab.workspaceName.trim() : fallback;
        const wsNum = hasWs && Number.isFinite(Number(tab.workspaceId)) ? Number(tab.workspaceId) : Infinity;
        const seen = order.get(name);
        if (!seen) order.set(name, { minId: wsNum, firstSeen: seq });
        else if (wsNum < seen.minId) seen.minId = wsNum;

        const title = typeof tab.title === 'string' ? tab.title : '';
        if (isOpenable(tab.url)) rows.push({ url: tab.url, title, workspaceName: name, seq });
        else skipped.push({ url: String(tab.url ?? ''), title, workspaceName: name });
        seq++;
      }
    }
  }

  const workspaces = [...order.entries()]
    .sort((a, b) => (a[1].minId - b[1].minId) || (a[1].firstSeen - b[1].firstSeen))
    .map(([name]) => name);
  const rank = new Map(workspaces.map((n, i) => [n, i]));
  const tabs = rows
    .sort((a, b) => (rank.get(a.workspaceName) - rank.get(b.workspaceName)) || (a.seq - b.seq))
    .map(({ url, title, workspaceName }) => ({ url, title, workspaceName }));
  const fingerprints = sessions.map((s) => `${s.id ?? ''}|${s.date ?? ''}`);

  return { workspaces, tabs, skipped, fingerprints };
}
```

Note: `Infinity - Infinity` is `NaN`, which is falsy, so two fallback workspaces fall through to `firstSeen` ordering. That is intended.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: all model + importer tests PASS.

- [ ] **Step 6: Check against the real export without committing it**

Run (PowerShell, from repo root):
```powershell
node -e "import('./src/lib/importer.js').then(m=>{const fs=require('fs');const f=fs.readdirSync('.').find(n=>n.startsWith('tab session manager'));const p=m.buildImportPlan(m.parseTsmExport(fs.readFileSync(f,'utf8')));console.log(p.workspaces.join(' | '));console.log('tabs',p.tabs.length,'skipped',p.skipped.length)})"
```
Expected: your 10 workspace names, in Opera's order, then `tabs 545 skipped 0`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/importer.js tests/importer.test.js tests/fixtures/tsm-sample.json
git commit -m "feat: Tab Session Manager import planner with tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Visibility and succession decisions (pure)

**Files:**
- Create: `src/lib/visibility.js`
- Test: `tests/visibility.test.js`

**Interfaces:**
- Consumes: `pickMostRecent` from `src/lib/model.js`.
- Produces (from `src/lib/visibility.js`), where `CachedTab = { id, windowId, ws, hidden, pinned, audible, discarded, active, lastAccessed }`:
  - `planVisibility(tabs: CachedTab[], currentWs: string): { toShow: number[], toHide: number[] }`
  - `discardCandidates(tabs: CachedTab[], ws: string): number[]`
  - `successorFor(tabs: CachedTab[], currentWs: string, activeId: number): number` (`-1` = none)

- [ ] **Step 1: Write the failing tests** — `tests/visibility.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planVisibility, discardCandidates, successorFor } from '../src/lib/visibility.js';

const tab = (id, ws, extra = {}) => ({
  id, windowId: 1, ws, hidden: false, pinned: false, audible: false,
  discarded: false, active: false, lastAccessed: id, ...extra,
});

test('hides visible tabs of other workspaces and shows hidden tabs of the current one', () => {
  const tabs = [tab(1, 'a'), tab(2, 'b'), tab(3, 'a', { hidden: true }), tab(4, 'b', { hidden: true })];
  assert.deepEqual(planVisibility(tabs, 'a'), { toShow: [3], toHide: [2] });
});

test('never hides the active tab or pinned tabs', () => {
  const tabs = [tab(1, 'b', { active: true }), tab(2, 'b', { pinned: true }), tab(3, 'b')];
  assert.deepEqual(planVisibility(tabs, 'a'), { toShow: [], toHide: [3] });
});

test('shows a hidden active tab even from another workspace', () => {
  const tabs = [tab(1, 'b', { active: true, hidden: true })];
  assert.deepEqual(planVisibility(tabs, 'a'), { toShow: [1], toHide: [] });
});

test('sends nothing when already correct', () => {
  const tabs = [tab(1, 'a'), tab(2, 'b', { hidden: true })];
  assert.deepEqual(planVisibility(tabs, 'a'), { toShow: [], toHide: [] });
});

test('discardCandidates skips pinned, active, audible and already discarded tabs', () => {
  const tabs = [
    tab(1, 'a'), tab(2, 'a', { pinned: true }), tab(3, 'a', { active: true }),
    tab(4, 'a', { audible: true }), tab(5, 'a', { discarded: true }), tab(6, 'b'),
  ];
  assert.deepEqual(discardCandidates(tabs, 'a'), [1]);
});

test('successorFor picks the most recent other tab of the current workspace', () => {
  const tabs = [tab(1, 'a', { active: true, lastAccessed: 50 }), tab(2, 'a', { lastAccessed: 10 }), tab(3, 'a', { lastAccessed: 30 }), tab(4, 'b', { lastAccessed: 99 }), tab(5, 'a', { pinned: true, lastAccessed: 98 })];
  assert.equal(successorFor(tabs, 'a', 1), 3);
});

test('successorFor returns -1 when the workspace has no other tab', () => {
  assert.equal(successorFor([tab(1, 'a', { active: true }), tab(2, 'b')], 'a', 1), -1);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: visibility tests FAIL — module not found.

- [ ] **Step 3: Implement** — `src/lib/visibility.js`

```js
// Pure decisions about which tabs to show, hide, discard, and which tab succeeds the active one.
import { pickMostRecent } from './model.js';

export function planVisibility(tabs, currentWs) {
  const toShow = [];
  const toHide = [];
  for (const t of tabs) {
    if (t.pinned) continue; // Firefox cannot hide pinned tabs: they show in every workspace
    const wanted = t.ws === currentWs || t.active;
    if (wanted && t.hidden) toShow.push(t.id);
    else if (!wanted && !t.hidden) toHide.push(t.id);
  }
  return { toShow, toHide };
}

export function discardCandidates(tabs, ws) {
  return tabs
    .filter((t) => t.ws === ws && !t.pinned && !t.active && !t.audible && !t.discarded)
    .map((t) => t.id);
}

export function successorFor(tabs, currentWs, activeId) {
  const best = pickMostRecent(tabs.filter((t) => t.ws === currentWs && !t.pinned && t.id !== activeId));
  return best ? best.id : -1;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/visibility.js tests/visibility.test.js
git commit -m "feat: pure visibility, discard and successor decisions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Extension shell and background core

Everything that runs in Firefox's background page: storage, the tab model, switching, events, the "Move to workspace" tab menu, workspace operations and keyboard commands. No sidebar yet: verification uses the keyboard shortcuts, the tab menu and the background console.

**Files:**
- Create: `src/manifest.json`, `src/icons/strip.svg`
- Create: `src/background/background.html`, `store.js`, `state.js`, `visibility.js`, `succession.js`, `switcher.js`, `events.js`, `menus.js`, `ops.js`, `main.js`

**Interfaces:**
- Consumes: Task 1 `model.js`, Task 3 `visibility.js` (lib), exact names as listed there.
- Produces:
  - `state.js`: `state` object `{ workspaces, settings, importedSessions, tabs: Map<number, CachedTab & {claimed:boolean}>, windowWs: Map<number,string>, lastFocusedWindow }`; `knownWs(id)`, `firstWs()`, `upsertTab(tab, ws) → entry`, `tabsInWindow(windowId)`, `tabsOfWs(windowId, ws)`, `countsByWs() → {[wsId]: n}`, `notifyChanged()`.
  - `store.js`: `loadAll()`, `saveWorkspaces(list)`, `saveSettings(s)`, `saveImportedSessions(list)`, `getTabWs(id)`, `setTabWs(id, ws)`, `getWindowWs(id)`, `setWindowWs(id, ws)`.
  - `visibility.js` (background): `applyVisibility(windowId): Promise`, `scheduleVisibility(windowId)`.
  - `succession.js`: `updateSuccession(windowId)`.
  - `switcher.js`: `setCurrent(windowId, ws)`, `discardWorkspace(windowId, ws): Promise`, `switchTo(windowId, ws, { discardLeft? }) : Promise` (ignores unknown workspace/window ids), `moveTabsTo(tabIds, ws): Promise`.
  - `menus.js`: `rebuildMenus()`, `onMenuClicked(info, tab)`. Sidebar menu item ids: `"ctx:edit"`, `"ctx:delete"`.
  - `ops.js`: `createWs(windowId, {name, icon, color}) → id`, `updateWs(id, {name, icon, color})`, `reorderWs(id, beforeId)`, `deleteWs(id, {mode: 'close'|'move', targetId})`, `setSettings(partial)`, `openEditor({mode, id, windowId})`.
  - Message protocol handled in `main.js` (used by Tasks 5 and 6): `getState {windowId}` → `{workspaces, current, counts, settings}`; `switch {windowId, id}`; `create {windowId, name, icon, color}`; `update {id, name, icon, color}`; `reorder {id, beforeId}`; `delete {id, mode, targetId}`; `openEditor {mode, id?, windowId}`; `setSettings {settings}`; `import {text, force}` (Task 6). Broadcasts: `{type:'changed'}`, `{type:'importProgress', done, total}`.

- [ ] **Step 1: Manifest** — `src/manifest.json`

```json
{
  "manifest_version": 2,
  "name": "Workspaces Strip",
  "version": "0.1.0",
  "description": "Opera-style workspaces in a slim sidebar strip; the tab bar shows only the current workspace.",
  "browser_specific_settings": {
    "gecko": { "id": "workspaces-strip@bport.local", "strict_min_version": "128.0" }
  },
  "permissions": ["tabs", "tabHide", "sessions", "storage", "menus", "menus.overrideContext"],
  "background": { "page": "background/background.html" },
  "icons": { "48": "icons/strip.svg", "96": "icons/strip.svg" },
  "sidebar_action": {
    "default_title": "Workspaces",
    "default_panel": "sidebar/sidebar.html",
    "default_icon": "icons/strip.svg",
    "open_at_install": true
  },
  "options_ui": { "page": "options/options.html", "open_in_tab": true },
  "commands": {
    "next-workspace": { "suggested_key": { "default": "Alt+Shift+Down" }, "description": "Next workspace" },
    "prev-workspace": { "suggested_key": { "default": "Alt+Shift+Up" }, "description": "Previous workspace" }
  }
}
```

`src/icons/strip.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="3" r="2.2" fill="#e5484d"/><circle cx="8" cy="8" r="2.2" fill="#0090ff"/><circle cx="8" cy="13" r="2.2" fill="#46a758"/></svg>
```

`src/background/background.html`:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<script type="module" src="main.js"></script>
```

- [ ] **Step 2: Storage** — `src/background/store.js`

```js
// Persistence: storage.local for workspaces/settings, sessions values for tab and window membership.

const DEFAULT_SETTINGS = { unloadOnLeave: true };

export async function loadAll() {
  const got = await browser.storage.local.get(['workspaces', 'settings', 'importedSessions']);
  return {
    workspaces: Array.isArray(got.workspaces) ? got.workspaces : [],
    settings: { ...DEFAULT_SETTINGS, ...(got.settings || {}) },
    importedSessions: Array.isArray(got.importedSessions) ? got.importedSessions : [],
  };
}

export const saveWorkspaces = (workspaces) => browser.storage.local.set({ workspaces });
export const saveSettings = (settings) => browser.storage.local.set({ settings });
export const saveImportedSessions = (importedSessions) => browser.storage.local.set({ importedSessions });

export async function getTabWs(tabId) {
  try { return await browser.sessions.getTabValue(tabId, 'ws'); } catch { return undefined; }
}
export function setTabWs(tabId, ws) {
  return browser.sessions.setTabValue(tabId, 'ws', ws).catch(() => {});
}
export async function getWindowWs(windowId) {
  try { return await browser.sessions.getWindowValue(windowId, 'ws'); } catch { return undefined; }
}
export function setWindowWs(windowId, ws) {
  return browser.sessions.setWindowValue(windowId, 'ws', ws).catch(() => {});
}
```

- [ ] **Step 3: In-memory model** — `src/background/state.js`

```js
// In-memory model of workspaces, settings, tabs and windows. Source of truth for every decision.
import { isKnown } from '../lib/model.js';

export const state = {
  workspaces: [],
  settings: { unloadOnLeave: true },
  importedSessions: [],
  tabs: new Map(),     // tabId -> { id, windowId, ws, hidden, pinned, audible, discarded, active, lastAccessed, claimed }
  windowWs: new Map(), // windowId -> current workspace id (normal windows only)
  lastFocusedWindow: null,
};

export const knownWs = (id) => isKnown(state.workspaces, id);
export const firstWs = () => state.workspaces[0]?.id ?? null;

export function upsertTab(tab, ws) {
  const prev = state.tabs.get(tab.id);
  const entry = {
    id: tab.id,
    windowId: tab.windowId,
    ws,
    hidden: !!tab.hidden,
    pinned: !!tab.pinned,
    audible: !!tab.audible,
    discarded: !!tab.discarded,
    active: !!tab.active,
    lastAccessed: tab.lastAccessed || 0,
    claimed: prev?.claimed || false,
  };
  state.tabs.set(tab.id, entry);
  return entry;
}

export function tabsInWindow(windowId) {
  const out = [];
  for (const t of state.tabs.values()) if (t.windowId === windowId) out.push(t);
  return out;
}

export const tabsOfWs = (windowId, ws) => tabsInWindow(windowId).filter((t) => t.ws === ws);

export function countsByWs() {
  const counts = {};
  for (const t of state.tabs.values()) counts[t.ws] = (counts[t.ws] || 0) + 1;
  return counts;
}

let notifyTimer = null;
export function notifyChanged() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    browser.runtime.sendMessage({ type: 'changed' }).catch(() => {}); // no listener open is fine
  }, 50);
}
```

- [ ] **Step 4: Batched show/hide** — `src/background/visibility.js`

```js
// Applies the visibility plan for a window in one show call and one hide call.
import { state, tabsInWindow } from './state.js';
import { planVisibility } from '../lib/visibility.js';

const timers = new Map();

export function scheduleVisibility(windowId) {
  clearTimeout(timers.get(windowId));
  timers.set(windowId, setTimeout(() => {
    timers.delete(windowId);
    applyVisibility(windowId);
  }, 30));
}

export async function applyVisibility(windowId) {
  const current = state.windowWs.get(windowId);
  if (!current) return;
  const { toShow, toHide } = planVisibility(tabsInWindow(windowId), current);
  if (toShow.length) {
    await browser.tabs.show(toShow).catch(() => {});
    for (const id of toShow) { const t = state.tabs.get(id); if (t) t.hidden = false; }
  }
  if (toHide.length) {
    // tabs.hide resolves with the ids it actually hid; refused tabs (e.g. sharing camera/mic/screen) stay visible.
    const hidden = await browser.tabs.hide(toHide).catch(() => []);
    for (const id of hidden) { const t = state.tabs.get(id); if (t) t.hidden = true; }
  }
}
```

- [ ] **Step 5: Successor** — `src/background/succession.js`

```js
// Keeps Firefox's "tab successor" inside the current workspace, so closing a tab stays in it.
import { state, tabsInWindow } from './state.js';
import { successorFor } from '../lib/visibility.js';

export function updateSuccession(windowId) {
  const tabs = tabsInWindow(windowId);
  const active = tabs.find((t) => t.active);
  if (!active) return;
  const next = successorFor(tabs, state.windowWs.get(windowId), active.id);
  browser.tabs.update(active.id, { successorTabId: next }).catch(() => {});
}
```

- [ ] **Step 6: Switching and moving** — `src/background/switcher.js`

```js
// Switching a window between workspaces, and moving tabs between workspaces.
import { state, knownWs, tabsInWindow, tabsOfWs, notifyChanged } from './state.js';
import { setWindowWs, setTabWs } from './store.js';
import { pickMostRecent } from '../lib/model.js';
import { discardCandidates } from '../lib/visibility.js';
import { applyVisibility } from './visibility.js';
import { updateSuccession } from './succession.js';

const tokens = new Map(); // windowId -> number; the newest switch request wins

export function setCurrent(windowId, ws) {
  state.windowWs.set(windowId, ws);
  setWindowWs(windowId, ws);
}

export async function discardWorkspace(windowId, ws) {
  const ids = discardCandidates(tabsOfWs(windowId, ws), ws);
  if (ids.length) await browser.tabs.discard(ids).catch(() => {});
}

export async function switchTo(windowId, ws, { discardLeft = state.settings.unloadOnLeave } = {}) {
  const from = state.windowWs.get(windowId);
  if (from === ws || !knownWs(ws) || !state.windowWs.has(windowId)) return; // unknown ids are ignored
  const token = (tokens.get(windowId) || 0) + 1;
  tokens.set(windowId, token);

  // 1. Mark the target as current first, so onActivated / onCreated see the new workspace.
  setCurrent(windowId, ws);
  // 2. Activate a tab of the target before hiding anything (the active tab can't be hidden).
  const target = pickMostRecent(tabsOfWs(windowId, ws).filter((t) => !t.pinned));
  if (target) await browser.tabs.update(target.id, { active: true }).catch(() => {});
  else await browser.tabs.create({ windowId, active: true }).catch(() => {});
  if (tokens.get(windowId) !== token) return; // a newer switch took over
  // 3. One batched show + hide, then successor, then UI.
  await applyVisibility(windowId);
  updateSuccession(windowId);
  notifyChanged();
  // 4. Free memory from the workspace we left.
  if (discardLeft && from) await discardWorkspace(windowId, from);
}

export async function moveTabsTo(tabIds, ws) {
  const windows = new Set();
  for (const id of tabIds) {
    const t = state.tabs.get(id);
    if (!t || t.ws === ws) continue;
    t.ws = ws;
    setTabWs(id, ws);
    windows.add(t.windowId);
  }
  for (const windowId of windows) {
    const current = state.windowWs.get(windowId);
    const active = tabsInWindow(windowId).find((t) => t.active);
    if (active && !active.pinned && active.ws !== current) {
      // The tab being looked at left this workspace: land on another tab of the current one.
      const other = pickMostRecent(tabsOfWs(windowId, current).filter((t) => !t.pinned));
      if (other) await browser.tabs.update(other.id, { active: true }).catch(() => {});
      else await browser.tabs.create({ windowId, active: true }).catch(() => {});
    }
    await applyVisibility(windowId);
    updateSuccession(windowId);
  }
  notifyChanged();
}
```

- [ ] **Step 7: Startup reconcile and event handlers** — `src/background/events.js`

```js
// Startup reconcile and all tab/window event handlers.
import { state, knownWs, firstWs, upsertTab, tabsOfWs, notifyChanged } from './state.js';
import { getTabWs, setTabWs, getWindowWs } from './store.js';
import { applyVisibility, scheduleVisibility } from './visibility.js';
import { updateSuccession } from './succession.js';
import { setCurrent, discardWorkspace } from './switcher.js';

const removed = new Set(); // tab ids closed while their onCreated handler was still awaiting

// Registers a normal window (popups such as our editor are ignored). Returns false for non-normal windows.
async function ensureWindow(windowId) {
  if (state.windowWs.has(windowId)) return true;
  const win = await browser.windows.get(windowId).catch(() => null);
  if (!win || win.type !== 'normal') return false;
  let ws = await getWindowWs(windowId);
  if (!knownWs(ws)) {
    const fromFocused = state.windowWs.get(state.lastFocusedWindow);
    ws = knownWs(fromFocused) ? fromFocused : firstWs();
  }
  setCurrent(windowId, ws);
  return true;
}

export async function reconcile() {
  const windows = await browser.windows.getAll({ populate: true, windowTypes: ['normal'] });
  for (const win of windows) {
    let ws = await getWindowWs(win.id);
    if (!knownWs(ws)) ws = firstWs();
    const values = await Promise.all(win.tabs.map((t) => getTabWs(t.id)));
    win.tabs.forEach((tab, i) => {
      let tws = values[i];
      if (!knownWs(tws)) { tws = ws; setTabWs(tab.id, tws); }
      upsertTab(tab, tws);
    });
    // The active tab can't be hidden, so the window shows the active tab's workspace.
    const active = win.tabs.find((t) => t.active);
    if (active && !active.pinned) ws = state.tabs.get(active.id).ws;
    setCurrent(win.id, ws);
  }
  for (const win of windows) {
    await applyVisibility(win.id);
    updateSuccession(win.id);
  }
  state.lastFocusedWindow = (windows.find((w) => w.focused) || windows[0])?.id ?? null;
  notifyChanged();
}

export async function onTabCreated(tab) {
  if (!(await ensureWindow(tab.windowId))) return;
  let ws = await getTabWs(tab.id); // present for undo-closed, duplicated and session-restored tabs
  if (removed.has(tab.id)) return;
  if (state.tabs.get(tab.id)?.claimed) return; // the importer already assigned this tab
  if (!knownWs(ws)) {
    ws = state.windowWs.get(tab.windowId);
    setTabWs(tab.id, ws);
  }
  upsertTab(tab, ws);
  if (tab.active && !tab.pinned && ws !== state.windowWs.get(tab.windowId)) setCurrent(tab.windowId, ws);
  scheduleVisibility(tab.windowId);
  updateSuccession(tab.windowId);
  notifyChanged();
}

async function workspaceIsEmpty(windowId, ws) {
  const live = new Set((await browser.tabs.query({ windowId })).map((t) => t.id));
  return !tabsOfWs(windowId, ws).some((t) => live.has(t.id) && !t.pinned);
}

export async function onTabActivated({ tabId, previousTabId, windowId }) {
  if (!state.windowWs.has(windowId)) return;
  for (const t of state.tabs.values()) if (t.windowId === windowId) t.active = false;
  const tab = state.tabs.get(tabId);
  if (!tab) return; // brand-new tab: onTabCreated handles it
  tab.active = true;
  tab.lastAccessed = Date.now();
  const current = state.windowWs.get(windowId);
  if (!tab.pinned && tab.ws !== current) {
    // previousTabId is undefined when the previously active tab was closed.
    if (previousTabId === undefined && (await workspaceIsEmpty(windowId, current))) {
      await browser.tabs.create({ windowId, active: true }).catch(() => {}); // stay in this workspace
      return;
    }
    // Reached a tab of another workspace some other way: follow it.
    setCurrent(windowId, tab.ws);
    if (state.settings.unloadOnLeave) discardWorkspace(windowId, current);
  }
  scheduleVisibility(windowId);
  updateSuccession(windowId);
  notifyChanged();
}

export function onTabUpdated(tabId, change) {
  const t = state.tabs.get(tabId);
  if (!t) return;
  for (const k of ['hidden', 'pinned', 'audible', 'discarded']) if (k in change) t[k] = change[k];
  if ('pinned' in change) {
    scheduleVisibility(t.windowId);
    notifyChanged();
  }
}

export function onTabRemoved(tabId, { windowId, isWindowClosing }) {
  removed.add(tabId);
  state.tabs.delete(tabId);
  if (!isWindowClosing) updateSuccession(windowId);
  notifyChanged();
}

export async function onTabAttached(tabId, { newWindowId }) {
  if (!(await ensureWindow(newWindowId))) return;
  const t = state.tabs.get(tabId);
  if (!t) return;
  t.windowId = newWindowId;
  const ws = state.windowWs.get(newWindowId);
  if (t.ws !== ws) { t.ws = ws; setTabWs(tabId, ws); }
  scheduleVisibility(newWindowId);
  updateSuccession(newWindowId);
  notifyChanged();
}

export function onTabDetached(tabId, { oldWindowId }) {
  updateSuccession(oldWindowId);
}

export async function onWindowCreated(win) {
  await ensureWindow(win.id);
  notifyChanged();
}

export function onWindowRemoved(windowId) {
  state.windowWs.delete(windowId);
  for (const [id, t] of state.tabs) if (t.windowId === windowId) state.tabs.delete(id);
  notifyChanged();
}

export function onWindowFocusChanged(windowId) {
  if (state.windowWs.has(windowId)) state.lastFocusedWindow = windowId;
}
```

- [ ] **Step 8: Menus** — `src/background/menus.js`

```js
// "Move to workspace" in the tab context menu, and the strip's own right-click items.
import { state } from './state.js';
import { moveTabsTo } from './switcher.js';

const SIDEBAR_URL = browser.runtime.getURL('sidebar/sidebar.html');

export async function rebuildMenus() {
  await browser.menus.removeAll();
  browser.menus.create({ id: 'move', title: 'Move to workspace', contexts: ['tab'] });
  for (const ws of state.workspaces) {
    browser.menus.create({ id: 'move:' + ws.id, parentId: 'move', title: `${ws.icon}  ${ws.name}`, contexts: ['tab'] });
  }
  // Shown only when the strip calls menus.overrideContext on a workspace button.
  browser.menus.create({ id: 'ctx:edit', title: 'Edit…', contexts: ['all'], viewTypes: ['sidebar'], documentUrlPatterns: [SIDEBAR_URL + '*'] });
  browser.menus.create({ id: 'ctx:delete', title: 'Delete…', contexts: ['all'], viewTypes: ['sidebar'], documentUrlPatterns: [SIDEBAR_URL + '*'] });
}

export async function onMenuClicked(info, tab) {
  const id = String(info.menuItemId);
  if (!id.startsWith('move:') || !tab) return; // ctx:* items are handled by the sidebar page
  const ws = id.slice('move:'.length);
  let ids = [tab.id];
  if (tab.highlighted) {
    ids = (await browser.tabs.query({ windowId: tab.windowId, highlighted: true })).map((t) => t.id);
  }
  await moveTabsTo(ids, ws);
}
```

- [ ] **Step 9: Workspace operations** — `src/background/ops.js`

```js
// Create / update / reorder / delete workspaces, settings, and opening the editor popup.
import { state, knownWs, notifyChanged } from './state.js';
import { saveWorkspaces, saveSettings } from './store.js';
import { makeId, createWorkspace, updateWorkspace, moveWorkspaceBefore, deleteWorkspace, neighbourOf } from '../lib/model.js';
import { switchTo, moveTabsTo } from './switcher.js';
import { rebuildMenus } from './menus.js';

async function commit() {
  await saveWorkspaces(state.workspaces);
  await rebuildMenus();
  notifyChanged();
}

export async function createWs(windowId, { name, icon, color } = {}) {
  const id = makeId();
  state.workspaces = updateWorkspace(createWorkspace(state.workspaces, name, id), id, { icon, color });
  await commit();
  if (windowId != null) await switchTo(windowId, id);
  return id;
}

export async function updateWs(id, changes) {
  state.workspaces = updateWorkspace(state.workspaces, id, changes);
  await commit();
}

export async function reorderWs(id, beforeId) {
  state.workspaces = moveWorkspaceBefore(state.workspaces, id, beforeId ?? null);
  await commit();
}

export async function deleteWs(id, { mode = 'move', targetId } = {}) {
  if (state.workspaces.length <= 1 || !knownWs(id)) return;
  const fallback = mode === 'move' && knownWs(targetId) && targetId !== id ? targetId : neighbourOf(state.workspaces, id);
  for (const [windowId, ws] of [...state.windowWs]) {
    if (ws === id) await switchTo(windowId, fallback, { discardLeft: false });
  }
  const ids = [...state.tabs.values()].filter((t) => t.ws === id).map((t) => t.id);
  if (mode === 'move') await moveTabsTo(ids, fallback);
  else if (ids.length) await browser.tabs.remove(ids).catch(() => {});
  state.workspaces = deleteWorkspace(state.workspaces, id);
  await commit();
}

export async function setSettings(partial) {
  state.settings = { ...state.settings, ...partial };
  await saveSettings(state.settings);
  notifyChanged();
}

export async function openEditor({ mode, id, windowId }) {
  const params = new URLSearchParams({ mode, windowId: String(windowId) });
  if (id) params.set('id', id);
  await browser.windows.create({
    type: 'popup',
    url: browser.runtime.getURL('edit/edit.html?' + params),
    width: 380,
    height: mode === 'delete' ? 260 : 360,
  });
}
```

- [ ] **Step 10: Wiring** — `src/background/main.js`

```js
// Entry point: init, deferred event wiring (events wait for reconcile), messages, commands.
import { state, countsByWs } from './state.js';
import { loadAll, saveWorkspaces } from './store.js';
import { createWorkspace, stepWorkspace } from '../lib/model.js';
import {
  reconcile, onTabCreated, onTabActivated, onTabUpdated, onTabRemoved, onTabAttached,
  onTabDetached, onWindowCreated, onWindowRemoved, onWindowFocusChanged,
} from './events.js';
import { switchTo, moveTabsTo } from './switcher.js';
import { rebuildMenus, onMenuClicked } from './menus.js';
import * as ops from './ops.js';

async function init() {
  Object.assign(state, await loadAll());
  if (!state.workspaces.length) {
    state.workspaces = createWorkspace([], 'Main');
    await saveWorkspaces(state.workspaces);
  }
  await rebuildMenus();
  await reconcile();
}

const ready = init();

// Events that arrive before reconcile finishes are queued (in order) behind `ready`.
const after = (fn) => (...args) =>
  ready.then(() => fn(...args)).catch((err) => console.error('[workspaces-strip]', err));

browser.tabs.onCreated.addListener(after(onTabCreated));
browser.tabs.onActivated.addListener(after(onTabActivated));
browser.tabs.onUpdated.addListener(after(onTabUpdated), { properties: ['hidden', 'pinned', 'audible', 'discarded'] });
browser.tabs.onRemoved.addListener(after(onTabRemoved));
browser.tabs.onAttached.addListener(after(onTabAttached));
browser.tabs.onDetached.addListener(after(onTabDetached));
browser.windows.onCreated.addListener(after(onWindowCreated));
browser.windows.onRemoved.addListener(after(onWindowRemoved));
browser.windows.onFocusChanged.addListener(after(onWindowFocusChanged));
browser.menus.onClicked.addListener(after(onMenuClicked));

browser.commands.onCommand.addListener(after(async (command) => {
  const win = await browser.windows.getLastFocused({ windowTypes: ['normal'] });
  const next = stepWorkspace(state.workspaces, state.windowWs.get(win.id), command === 'next-workspace' ? 1 : -1);
  if (next) await switchTo(win.id, next);
}));

const handlers = {
  getState: ({ windowId }) => ({
    workspaces: state.workspaces,
    current: state.windowWs.get(windowId) ?? null,
    counts: countsByWs(),
    settings: state.settings,
  }),
  switch: ({ windowId, id }) => switchTo(windowId, id),
  create: ({ windowId, name, icon, color }) => ops.createWs(windowId, { name, icon, color }),
  update: ({ id, name, icon, color }) => ops.updateWs(id, { name, icon, color }),
  reorder: ({ id, beforeId }) => ops.reorderWs(id, beforeId),
  delete: ({ id, mode, targetId }) => ops.deleteWs(id, { mode, targetId }),
  openEditor: (msg) => ops.openEditor(msg),
  setSettings: ({ settings }) => ops.setSettings(settings),
  // Task 6 adds: import
};

browser.runtime.onMessage.addListener((msg, sender) => {
  const fn = handlers[msg?.type];
  if (!fn) return undefined; // e.g. our own 'changed' broadcasts
  return ready.then(() => fn(msg, sender));
});

// Handy for manual testing from the background console (about:debugging → Inspect).
globalThis.wsDebug = { state, switchTo, moveTabsTo, ops };
```

- [ ] **Step 11: Run unit tests (nothing should break)**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 12: Manual check in Firefox**

The sidebar/options pages don't exist yet, so Firefox will show an empty sidebar; that's expected.

1. Firefox → `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick `src/manifest.json`.
2. Click **Inspect** on "Workspaces Strip". Console shows no errors.
3. In that console:
   ```js
   const win = (await browser.windows.getCurrent()).id
   wsDebug.state.workspaces            // [{ name: 'Main', … }]
   await wsDebug.ops.createWs(win, { name: 'Test' })
   ```
   Expected: a new tab opens, all previous tabs disappear from the tab bar (Firefox shows its one-time "extension is hiding tabs" notice).
4. Press **Alt+Shift+Up**: back to Main, the old tabs return and the Test tab is hidden. **Alt+Shift+Down**: Test again.
5. In Main, right-click a tab → **Move to workspace ▸ T  Test**: the tab disappears from Main. Switch to Test: it's there.
6. In Test, close every tab one by one: the last close gives a fresh New Tab and you stay in Test.
7. Open the ⌄ "List all tabs" menu, click a hidden Main tab: the window switches to Main.

- [ ] **Step 13: Commit**

```bash
git add src/manifest.json src/icons src/background
git commit -m "feat: background core - tab model, switching, events, tab menu, commands

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Sidebar strip and editor popup

**Files:**
- Create: `src/sidebar/sidebar.html`, `src/sidebar/sidebar.css`, `src/sidebar/sidebar.js`
- Create: `src/edit/edit.html`, `src/edit/edit.css`, `src/edit/edit.js`

**Interfaces:**
- Consumes: messages `getState`, `switch`, `reorder`, `openEditor`, `create`, `update`, `delete`; broadcast `changed`; menu ids `ctx:edit`, `ctx:delete`; `PALETTE` from `src/lib/model.js`.

- [ ] **Step 1: Strip markup and style**

`src/sidebar/sidebar.html`:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="sidebar.css">
</head>
<body>
  <nav id="strip"></nav>
  <button id="add" title="New workspace">+</button>
  <script type="module" src="sidebar.js"></script>
</body>
</html>
```

`src/sidebar/sidebar.css`:

```css
:root { color-scheme: light dark; }
html, body { margin: 0; height: 100%; overflow: hidden; font: 14px system-ui, sans-serif; }
body {
  display: flex; flex-direction: column; align-items: center;
  box-sizing: border-box; padding: 8px 0; gap: 8px;
}
#strip {
  flex: 1; width: 100%; overflow-y: auto; scrollbar-width: none;
  display: flex; flex-direction: column; align-items: center; gap: 8px; padding-top: 2px;
}
.ws, #add {
  flex: none; width: 32px; height: 32px; border-radius: 50%; padding: 0;
  display: grid; place-items: center; cursor: pointer; position: relative;
  font: 600 15px system-ui, sans-serif;
}
.ws { border: none; color: #fff; opacity: 0.7; text-shadow: 0 1px 1px rgb(0 0 0 / 0.35); }
.ws:hover { opacity: 1; }
.ws.current { opacity: 1; }
.ws.current::before {
  content: ''; position: absolute; left: -8px; top: 6px; bottom: 6px;
  width: 3px; border-radius: 2px; background: CanvasText;
}
.ws.drop-before { box-shadow: 0 -4px 0 -1px CanvasText; }
#add { border: 1px dashed GrayText; background: transparent; color: GrayText; font-size: 18px; }
#add:hover { color: CanvasText; border-color: CanvasText; }
```

- [ ] **Step 2: Strip behavior** — `src/sidebar/sidebar.js`

```js
// The strip: renders workspaces for this window and forwards clicks to the background.
const strip = document.getElementById('strip');
const addButton = document.getElementById('add');
const { id: windowId } = await browser.windows.getCurrent();

let contextWsId = null;
let dragId = null;

const send = (msg) => browser.runtime.sendMessage({ windowId, ...msg });

async function refresh() {
  render(await send({ type: 'getState' }));
}

function render({ workspaces, current, counts }) {
  strip.replaceChildren(...workspaces.map((ws) => {
    const b = document.createElement('button');
    b.className = 'ws' + (ws.id === current ? ' current' : '');
    b.style.backgroundColor = ws.color;
    b.textContent = ws.icon;
    const n = counts[ws.id] || 0;
    b.title = `${ws.name} — ${n} tab${n === 1 ? '' : 's'}`;
    b.draggable = true;

    b.addEventListener('click', () => send({ type: 'switch', id: ws.id }));
    b.addEventListener('contextmenu', () => {
      contextWsId = ws.id;
      browser.menus.overrideContext({ showDefaults: false });
    });
    b.addEventListener('dragstart', (e) => {
      dragId = ws.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', ws.id);
    });
    b.addEventListener('dragover', (e) => {
      if (dragId && dragId !== ws.id) { e.preventDefault(); b.classList.add('drop-before'); }
    });
    b.addEventListener('dragleave', () => b.classList.remove('drop-before'));
    b.addEventListener('drop', (e) => {
      e.preventDefault();
      b.classList.remove('drop-before');
      if (dragId && dragId !== ws.id) send({ type: 'reorder', id: dragId, beforeId: ws.id });
      dragId = null;
    });
    b.addEventListener('dragend', () => { dragId = null; });
    return b;
  }));
}

addButton.addEventListener('click', () => send({ type: 'openEditor', mode: 'create' }));

browser.menus.onClicked.addListener((info) => {
  if (!contextWsId) return; // the right-click happened in another window's strip
  if (info.menuItemId === 'ctx:edit') send({ type: 'openEditor', mode: 'edit', id: contextWsId });
  if (info.menuItemId === 'ctx:delete') send({ type: 'openEditor', mode: 'delete', id: contextWsId });
});
browser.menus.onHidden.addListener(() => { setTimeout(() => { contextWsId = null; }, 0); });

browser.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'changed') refresh();
});

refresh();
```

Note: `onHidden` fires before `onClicked` in some Firefox versions; the `setTimeout` keeps `contextWsId` alive until the click handler has run.

- [ ] **Step 3: Editor popup**

`src/edit/edit.html`:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Workspace</title>
  <link rel="stylesheet" href="edit.css">
</head>
<body>
  <form id="edit" hidden>
    <h1 id="edit-title">Workspace</h1>
    <label>Name <input id="name" required maxlength="40" autocomplete="off"></label>
    <label>Icon <input id="icon" maxlength="8" placeholder="Letter or emoji" autocomplete="off"></label>
    <div id="swatches"></div>
    <label class="inline">Custom color <input id="color" type="color"></label>
    <div class="row">
      <button type="button" class="cancel">Cancel</button>
      <button type="submit">Save</button>
    </div>
  </form>

  <form id="remove" hidden>
    <h1>Delete workspace</h1>
    <p id="question"></p>
    <div id="choices">
      <label class="inline"><input type="radio" name="mode" value="move" checked> Move its tabs to <select id="target"></select></label>
      <label class="inline"><input type="radio" name="mode" value="close"> Close its tabs</label>
    </div>
    <div class="row">
      <button type="button" class="cancel">Cancel</button>
      <button type="submit" id="confirm-delete" class="danger">Delete</button>
    </div>
  </form>

  <script type="module" src="edit.js"></script>
</body>
</html>
```

`src/edit/edit.css`:

```css
:root { color-scheme: light dark; }
body { margin: 0; padding: 16px; font: 14px system-ui, sans-serif; }
h1 { font-size: 16px; margin: 0 0 12px; }
form { display: flex; flex-direction: column; gap: 10px; }
label { display: flex; flex-direction: column; gap: 4px; }
label.inline { flex-direction: row; align-items: center; gap: 8px; }
input:not([type=radio]):not([type=color]), select { padding: 6px; font: inherit; }
#swatches { display: flex; flex-wrap: wrap; gap: 6px; }
#swatches button { width: 24px; height: 24px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; padding: 0; }
#swatches button.selected { border-color: CanvasText; }
.row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.row button { padding: 6px 14px; font: inherit; }
.danger { background: #e5484d; color: #fff; border: none; border-radius: 4px; }
```

`src/edit/edit.js`:

```js
// Popup for creating, editing and deleting a workspace.
import { PALETTE } from '../lib/model.js';

const params = new URLSearchParams(location.search);
const mode = params.get('mode');           // 'create' | 'edit' | 'delete'
const id = params.get('id');
const windowId = Number(params.get('windowId'));

const s = await browser.runtime.sendMessage({ type: 'getState', windowId });
const ws = s.workspaces.find((w) => w.id === id);

for (const b of document.querySelectorAll('.cancel')) b.addEventListener('click', () => window.close());

if (mode === 'delete' && ws) showDelete();
else showEdit();

function showEdit() {
  const form = document.getElementById('edit');
  const name = document.getElementById('name');
  const icon = document.getElementById('icon');
  const color = document.getElementById('color');
  const swatches = document.getElementById('swatches');
  form.hidden = false;

  document.getElementById('edit-title').textContent = ws ? 'Edit workspace' : 'New workspace';
  name.value = ws?.name ?? '';
  icon.value = ws?.icon ?? '';
  color.value = ws?.color ?? PALETTE[s.workspaces.length % PALETTE.length];

  const paint = () => {
    for (const b of swatches.children) b.classList.toggle('selected', b.dataset.color === color.value);
  };
  for (const c of PALETTE) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.color = c;
    b.style.background = c;
    b.addEventListener('click', () => { color.value = c; paint(); });
    swatches.append(b);
  }
  color.addEventListener('input', paint);
  paint();
  name.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = { name: name.value, icon: icon.value, color: color.value };
    if (ws) await browser.runtime.sendMessage({ type: 'update', id: ws.id, ...payload });
    else await browser.runtime.sendMessage({ type: 'create', windowId, ...payload });
    window.close();
  });
}

function showDelete() {
  const form = document.getElementById('remove');
  const question = document.getElementById('question');
  const choices = document.getElementById('choices');
  const target = document.getElementById('target');
  const confirmButton = document.getElementById('confirm-delete');
  form.hidden = false;

  const count = s.counts[ws.id] || 0;
  if (s.workspaces.length <= 1) {
    question.textContent = 'You can’t delete your only workspace.';
    choices.hidden = true;
    confirmButton.disabled = true;
    return;
  }
  question.textContent = `Delete “${ws.name}”? It has ${count} tab${count === 1 ? '' : 's'}.`;
  choices.hidden = count === 0;
  for (const w of s.workspaces) {
    if (w.id === ws.id) continue;
    target.append(new Option(`${w.icon}  ${w.name}`, w.id));
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const chosen = form.querySelector('input[name=mode]:checked').value;
    await browser.runtime.sendMessage({ type: 'delete', id: ws.id, mode: chosen, targetId: target.value });
    window.close();
  });
}
```

- [ ] **Step 4: Manual check in Firefox**

1. `about:debugging` → **Reload** the add-on. Open the sidebar (View → Sidebar → Workspaces, or the toolbar icon).
2. The strip shows one circle per workspace; the current one has a bar on its left; hovering shows "Name — N tabs".
3. Click circles: switching works as with the shortcuts.
4. **+** → popup → name "Music", icon 🎵, pick a color → Save: a new circle appears and becomes current.
5. Right-click a circle → **Edit…** changes name/icon/color; **Delete…** offers "Move its tabs to" / "Close its tabs"; deleting the current workspace switches to the chosen/neighbouring one. With one workspace left, Delete is disabled.
6. Drag a circle onto another: it moves before that one; the tab menu's "Move to workspace" list follows the new order.
7. Open a second window (Ctrl+N): it starts on the same workspace as the window you came from; its strip highlights its own current workspace independently.

- [ ] **Step 5: Commit**

```bash
git add src/sidebar src/edit
git commit -m "feat: sidebar strip and workspace editor popup

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Import runner and options page

**Files:**
- Create: `src/background/import-run.js`
- Modify: `src/background/main.js` (register the `import` handler)
- Create: `src/options/options.html`, `src/options/options.css`, `src/options/options.js`

**Interfaces:**
- Consumes: `parseTsmExport`, `buildImportPlan`, `ImportError` (Task 2); `makeId`, `createWorkspace` (Task 1); `state`, `upsertTab`, `notifyChanged` (state.js); `saveWorkspaces`, `saveImportedSessions`, `setTabWs` (store.js); `applyVisibility` (background visibility.js); `updateSuccession`; `rebuildMenus`; the `handlers` table in `main.js`.
- Produces: `runImport(text, windowId, { force, onProgress }) → { needsConfirm: true } | { created, workspaces, skipped: {url,title,workspaceName,reason}[] }`; message `import {text, force}` → that result or `{ error }`.

- [ ] **Step 1: Import runner** — `src/background/import-run.js`

```js
// Turns an import plan into real (unloaded) tabs assigned to workspaces.
import { parseTsmExport, buildImportPlan } from '../lib/importer.js';
import { makeId, createWorkspace } from '../lib/model.js';
import { state, upsertTab, notifyChanged } from './state.js';
import { saveWorkspaces, saveImportedSessions, setTabWs } from './store.js';
import { applyVisibility } from './visibility.js';
import { updateSuccession } from './succession.js';
import { rebuildMenus } from './menus.js';

const NOT_ALLOWED = 'Firefox does not let extensions open this address';

export async function runImport(text, windowId, { force = false, onProgress = () => {} } = {}) {
  const plan = buildImportPlan(parseTsmExport(text)); // throws ImportError on bad files

  if (!force && plan.fingerprints.some((f) => state.importedSessions.includes(f))) {
    return { needsConfirm: true };
  }

  // Same-named workspaces are reused; new ones are appended in plan order.
  const idByName = new Map(state.workspaces.map((w) => [w.name, w.id]));
  for (const name of plan.workspaces) {
    if (idByName.has(name)) continue;
    const id = makeId();
    state.workspaces = createWorkspace(state.workspaces, name, id);
    idByName.set(name, id);
  }
  await saveWorkspaces(state.workspaces);
  await rebuildMenus();

  const skipped = plan.skipped.map((s) => ({ ...s, reason: NOT_ALLOWED }));
  let created = 0;
  for (let i = 0; i < plan.tabs.length; i++) {
    const row = plan.tabs[i];
    const ws = idByName.get(row.workspaceName);
    try {
      const props = { windowId, url: row.url, active: false, discarded: true };
      if (row.title) props.title = row.title;
      const tab = await browser.tabs.create(props);
      upsertTab(tab, ws).claimed = true; // onTabCreated must not reassign it
      setTabWs(tab.id, ws);
      created++;
    } catch (err) {
      skipped.push({ ...row, reason: String(err?.message || err) });
    }
    if (i % 10 === 0 || i === plan.tabs.length - 1) onProgress(i + 1, plan.tabs.length);
    if (i % 50 === 49) await applyVisibility(windowId); // keep the tab bar from filling up mid-import
  }

  state.importedSessions = [...new Set([...state.importedSessions, ...plan.fingerprints])];
  await saveImportedSessions(state.importedSessions);
  await applyVisibility(windowId);
  updateSuccession(windowId);
  notifyChanged();
  return { created, workspaces: plan.workspaces.length, skipped };
}
```

- [ ] **Step 2: Add the `import` message** — two edits in `src/background/main.js`.

Add to the import block at the top of the file:

```js
import { runImport } from './import-run.js';
import { ImportError } from '../lib/importer.js';
```

Replace the line `  // Task 6 adds: import` inside the `handlers` object with:

```js
  import: async ({ text, force }, sender) => {
    const windowId = sender.tab?.windowId ?? (await browser.windows.getLastFocused({ windowTypes: ['normal'] })).id;
    try {
      return await runImport(text, windowId, {
        force,
        onProgress: (done, total) => browser.runtime.sendMessage({ type: 'importProgress', done, total }).catch(() => {}),
      });
    } catch (err) {
      if (err instanceof ImportError) return { error: err.message };
      throw err;
    }
  },
```

- [ ] **Step 3: Options page**

`src/options/options.html`:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Workspaces Strip</title>
  <link rel="stylesheet" href="options.css">
</head>
<body>
  <h1>Workspaces Strip</h1>

  <section>
    <h2>Settings</h2>
    <label><input type="checkbox" id="unload"> Unload tabs when leaving a workspace (tabs playing audio are kept)</label>
  </section>

  <section>
    <h2>Import from Tab Session Manager</h2>
    <p>Pick a <code>.json</code> export. Tabs open unloaded in this window and go into workspaces with the same names.</p>
    <input type="file" id="file" accept=".json,application/json">
    <progress id="progress" hidden></progress>
    <div id="result"></div>
  </section>

  <script type="module" src="options.js"></script>
</body>
</html>
```

`src/options/options.css`:

```css
:root { color-scheme: light dark; }
body { max-width: 720px; margin: 24px auto; padding: 0 16px; font: 15px system-ui, sans-serif; }
section { margin: 24px 0; }
progress { display: block; width: 100%; margin: 12px 0; }
#result { margin-top: 12px; white-space: pre-wrap; }
#result ul { font-size: 13px; }
```

`src/options/options.js`:

```js
// Settings toggle and Tab Session Manager import.
const unload = document.getElementById('unload');
const file = document.getElementById('file');
const progress = document.getElementById('progress');
const result = document.getElementById('result');

const { id: windowId } = await browser.windows.getCurrent();
const s = await browser.runtime.sendMessage({ type: 'getState', windowId });
unload.checked = s.settings.unloadOnLeave;
unload.addEventListener('change', () =>
  browser.runtime.sendMessage({ type: 'setSettings', settings: { unloadOnLeave: unload.checked } }));

browser.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'importProgress') return;
  progress.max = msg.total;
  progress.value = msg.done;
});

file.addEventListener('change', async () => {
  const f = file.files[0];
  if (f) await run(await f.text(), false);
  file.value = '';
});

async function run(text, force) {
  result.textContent = '';
  progress.hidden = false;
  progress.removeAttribute('value');
  const r = await browser.runtime.sendMessage({ type: 'import', text, force });
  progress.hidden = true;

  if (r?.error) { result.textContent = r.error; return; }
  if (r?.needsConfirm) {
    if (confirm('This session was already imported. Import it again? Its tabs will be duplicated.')) return run(text, true);
    result.textContent = 'Import cancelled.';
    return;
  }
  result.textContent = `${r.created} tabs in ${r.workspaces} workspaces, ${r.skipped.length} skipped.`;
  if (r.skipped.length) {
    const list = document.createElement('ul');
    for (const sk of r.skipped) {
      const li = document.createElement('li');
      li.textContent = `[${sk.workspaceName}] ${sk.title || '(no title)'} — ${sk.url} (${sk.reason})`;
      list.append(li);
    }
    result.append(list);
  }
}
```

- [ ] **Step 4: Unit tests still pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 5: Manual check with a small sample**

Create a ~20-tab sample from the real export **outside the repo** (it contains private URLs):

```powershell
node -e "const fs=require('fs');const f=fs.readdirSync('.').find(n=>n.startsWith('tab session manager'));const s=JSON.parse(fs.readFileSync(f,'utf8'))[0];const out={...s,id:'sample-20',windows:{}};let n=0;for(const [wid,w] of Object.entries(s.windows)){out.windows[wid]={};const byWs={};for(const [tid,t] of Object.entries(w)){byWs[t.workspaceName]=(byWs[t.workspaceName]||0)+1;if(byWs[t.workspaceName]<=2&&n<20){out.windows[wid][tid]=t;n++}}}fs.writeFileSync(process.env.TEMP+'\\tsm-sample-20.json',JSON.stringify([out]));console.log('wrote',n,'tabs to',process.env.TEMP+'\\tsm-sample-20.json')"
```

1. Reload the add-on. `about:addons` → Workspaces Strip → **Options** (opens in a tab).
2. Import `%TEMP%\tsm-sample-20.json`. Expected: progress bar, then "20 tabs in 10 workspaces, 0 skipped" (or fewer workspaces if the sample cut some). New circles appear in the strip, named like the Opera workspaces, in Opera's order.
3. Switch through the workspaces: each shows its own imported tabs, unloaded (they load when clicked).
4. Import the same file again: the "already imported" confirmation appears; Cancel leaves everything unchanged.
5. Pick a non-JSON file (e.g. `README.md`): "This file is not valid JSON." and nothing changes.
6. Toggle the "Unload tabs" setting off, reload the options page: it stays off.

- [ ] **Step 6: Commit**

```bash
git add src/background/import-run.js src/background/main.js src/options
git commit -m "feat: Tab Session Manager import and options page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Slim sidebar, README, full verification

**Files:**
- Create: `userChrome/userChrome.css`
- Create: `README.md`

- [ ] **Step 1: userChrome.css** — `userChrome/userChrome.css`

```css
/* Workspaces Strip: make its sidebar a slim 48px column without a header.
   Requires about:config  toolkit.legacyUserProfileCustomizations.stylesheets = true
   Copy into <your Firefox profile>/chrome/userChrome.css and restart Firefox.
   The sidebarcommand value is derived from the extension id workspaces-strip@bport.local. */

#sidebar-box[sidebarcommand^="workspaces-strip_bport_local"] {
  min-width: 48px !important;
  max-width: 48px !important;
  width: 48px !important;
}

#sidebar-box[sidebarcommand^="workspaces-strip_bport_local"] #sidebar-header {
  display: none !important;
}

#sidebar-box[sidebarcommand^="workspaces-strip_bport_local"] ~ #sidebar-splitter {
  display: none !important;
}
```

- [ ] **Step 2: README** — `README.md`

````markdown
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

## Permanent install (self-signed)

Firefox only keeps signed add-ons installed. Mozilla signs private add-ons for free:

1. Zip the **contents** of `src/` (manifest.json at the zip root).
2. https://addons.mozilla.org/developers/ → **Submit a New Add-on** → **On your own**
   (unlisted) → upload the zip. Signing is automatic and usually takes minutes.
3. Download the signed `.xpi` and open it in Firefox to install.
4. For each update, bump `version` in `src/manifest.json` and repeat.

## Credits

Tab-hiding approach informed by Sidebery (MIT, © 2018 mbnuqw). No Sidebery code is included.
````

- [ ] **Step 3: Full manual checklist** (temporary add-on, slim strip set up)

Work through the spec's checklist and tick each:
- [ ] create / edit (name, icon, color) / reorder / delete (move tabs, close tabs, last workspace protected)
- [ ] switch by click and by Alt+Shift+Up/Down; most recently used tab is reactivated
- [ ] new tab (Ctrl+T) and link opened in new tab join the current workspace
- [ ] tab menu "Move to workspace" incl. several selected tabs (Ctrl+click tabs first)
- [ ] close a tab → next tab is from the same workspace
- [ ] close the last tab → fresh New Tab, workspace unchanged
- [ ] Ctrl+Shift+T after closing a tab in workspace A while in B → tab returns to A and the window follows it to A
- [ ] "List all tabs" (⌄) → click a hidden tab → window switches to its workspace
- [ ] play audio in a tab, switch away → audio keeps playing; with "Unload" on, other tabs of that workspace show as unloaded
- [ ] pin a tab → it is visible in every workspace
- [ ] two windows on different workspaces stay independent
- [ ] quit and restart Firefox (with "Open previous windows and tabs" enabled) → every tab is back in its workspace, each window on its workspace, hidden tabs hidden

Note: a **temporary** add-on is removed on restart, so the restart check needs the signed
add-on (README "Permanent install"), or reload the temporary add-on right after restart and
confirm the reconcile puts tabs back (tab values survive because Firefox stores them with
the session).

- [ ] **Step 4: Full import**

Import the real export from Options. Expected summary: **"545 tabs in 10 workspaces, 0 skipped"**.
Spot-check: hover a few circles in the strip and compare their tab counts with Opera.

- [ ] **Step 5: Commit**

```bash
git add userChrome README.md
git commit -m "docs: slim sidebar userChrome.css and README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
