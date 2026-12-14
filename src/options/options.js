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

const tabCount = document.getElementById('tab-count');
const tabCountCurrent = document.getElementById('tab-count-current');
// The sub-option only matters while tab counts are shown.
const syncTabCountSub = () => {
  tabCountCurrent.disabled = !tabCount.checked;
  tabCountCurrent.parentElement.classList.toggle('disabled', !tabCount.checked);
};
tabCount.checked = !!s.settings.showTabCount;
tabCountCurrent.checked = !!s.settings.tabCountCurrentOnly;
syncTabCountSub();
tabCount.addEventListener('change', () => {
  syncTabCountSub();
  browser.runtime.sendMessage({ type: 'setSettings', settings: { showTabCount: tabCount.checked } });
});
tabCountCurrent.addEventListener('change', () =>
  browser.runtime.sendMessage({ type: 'setSettings', settings: { tabCountCurrentOnly: tabCountCurrent.checked } }));

for (const radio of document.querySelectorAll('input[name=shape]')) {
  radio.checked = radio.value === (s.settings.workspaceShape || 'circle');
  radio.addEventListener('change', () =>
    browser.runtime.sendMessage({ type: 'setSettings', settings: { workspaceShape: radio.value } }));
}

// Sidebar color: null follows the Firefox theme. Saved shortly after the picker stops moving.
const sidebarColor = document.getElementById('sidebar-color');
const sidebarNote = document.getElementById('sidebar-note');
const showSidebarColor = (color) => {
  const custom = /^#[0-9a-f]{6}$/i.test(color || ''); // anything else (e.g. an old 'transparent') = theme
  if (custom) sidebarColor.value = color;
  sidebarNote.textContent = custom ? '' : 'Following the Firefox theme';
};
const saveSidebarColor = (color) => {
  showSidebarColor(color);
  browser.runtime.sendMessage({ type: 'setSettings', settings: { sidebarColor: color } });
};
let colorTimer = null;
showSidebarColor(s.settings.sidebarColor);
sidebarColor.addEventListener('input', () => {
  clearTimeout(colorTimer);
  colorTimer = setTimeout(() => saveSidebarColor(sidebarColor.value), 120);
});
document.getElementById('sidebar-theme').addEventListener('click', () => {
  clearTimeout(colorTimer);
  saveSidebarColor(null);
});
// Unload idle tabs: the slider covers 0–60 min for quick changes; the box takes any whole number.
const idleRange = document.getElementById('idle-range');
const idleMinutes = document.getElementById('idle-minutes');
const idleNote = document.getElementById('idle-note');
const idlePinned = document.getElementById('idle-pinned');
const keepSites = document.getElementById('keep-sites');
const showIdle = (m) => {
  idleMinutes.value = m;
  idleRange.value = Math.min(m, 60);
  idleNote.textContent = m === 0 ? 'Off' : '';
};
let idleTimer = null;
const saveIdle = (m) => {
  showIdle(m);
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() =>
    browser.runtime.sendMessage({ type: 'setSettings', settings: { idleUnloadMinutes: m } }), 300);
};
showIdle(s.settings.idleUnloadMinutes || 0);
idleRange.addEventListener('input', () => saveIdle(Number(idleRange.value)));
idleMinutes.addEventListener('input', () => {
  const m = Math.round(Number(idleMinutes.value));
  if (idleMinutes.value !== '' && Number.isFinite(m) && m >= 0) {
    idleRange.value = Math.min(m, 60);
    idleNote.textContent = m === 0 ? 'Off' : '';
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() =>
      browser.runtime.sendMessage({ type: 'setSettings', settings: { idleUnloadMinutes: m } }), 300);
  }
});
idleMinutes.addEventListener('change', () => {
  const m = Math.round(Number(idleMinutes.value));
  showIdle(Number.isFinite(m) && m >= 0 ? m : Number(idleRange.value)); // tidy what was typed
});
const keepAudible = document.getElementById('keep-audible');
keepAudible.checked = s.settings.keepAudible !== false;
keepAudible.addEventListener('change', () =>
  browser.runtime.sendMessage({ type: 'setSettings', settings: { keepAudible: keepAudible.checked } }));
const idleEverywhere = document.getElementById('idle-everywhere');
idleEverywhere.checked = !!s.settings.idleUnloadEverywhere;
idleEverywhere.addEventListener('change', () =>
  browser.runtime.sendMessage({ type: 'setSettings', settings: { idleUnloadEverywhere: idleEverywhere.checked } }));
idlePinned.checked = !!s.settings.idleUnloadPinned;
idlePinned.addEventListener('change', () =>
  browser.runtime.sendMessage({ type: 'setSettings', settings: { idleUnloadPinned: idlePinned.checked } }));

// Sites are cleaned up by the background (addresses become hosts, junk is dropped); show the result.
keepSites.value = (s.settings.keepSites || []).join('\n');
keepSites.addEventListener('change', async () => {
  await browser.runtime.sendMessage({ type: 'setSettings', settings: { keepSites: keepSites.value } });
  const fresh = await browser.runtime.sendMessage({ type: 'getState', windowId });
  keepSites.value = (fresh.settings.keepSites || []).join('\n');
});

// Import and restore share one progress message; it goes to whichever bar is running.
let activeProgress = progress;
browser.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== 'importProgress') return;
  activeProgress.max = msg.total;
  activeProgress.value = msg.done;
});

async function withProgress(bar, out, message) {
  out.textContent = '';
  activeProgress = bar;
  bar.hidden = false;
  bar.removeAttribute('value');
  try {
    return await browser.runtime.sendMessage(message);
  } finally {
    bar.hidden = true;
  }
}

function listSkipped(out, skipped) {
  if (!skipped.length) return;
  const list = document.createElement('ul');
  for (const sk of skipped) {
    const li = document.createElement('li');
    li.textContent = `[${sk.workspaceName}] ${sk.title || '(no title)'} — ${sk.url} (${sk.reason})`;
    list.append(li);
  }
  out.append(list);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// --- Backup ---
const backupProgress = document.getElementById('backup-progress');
const backupResult = document.getElementById('backup-result');
const restoreFile = document.getElementById('restore-file');

document.getElementById('export').addEventListener('click', async () => {
  const data = await browser.runtime.sendMessage({ type: 'exportBackup' });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `workspaces-strip-backup-${data.exportedAt.slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  backupResult.textContent = `Exported ${plural(data.workspaces.length, 'workspace')} and ${plural(data.tabs.length, 'tab')}.`;
});

document.getElementById('restore').addEventListener('click', () => restoreFile.click());
restoreFile.addEventListener('change', async () => {
  const f = restoreFile.files[0];
  restoreFile.value = '';
  if (!f) return;
  const text = await f.text();
  if (!confirm('Restore this backup? Missing workspaces and tabs are added (unloaded). Workspace names, icons and colors, and these settings, are set from the backup.')) return;
  const r = await withProgress(backupProgress, backupResult, { type: 'restoreBackup', text });
  if (r?.error) { backupResult.textContent = r.error; return; }
  sessionStorage.setItem('restoreResult', JSON.stringify(r));
  location.reload(); // the settings above now come from the backup
});

function showRestoreResult(r) {
  const parts = [`${r.created} tabs restored in ${r.workspaces} workspaces (${r.added} new)`];
  if (r.alreadyOpen) parts.push(`${r.alreadyOpen} already open`);
  parts.push(`${r.skipped.length} skipped`);
  backupResult.textContent = parts.join(', ') + '.';
  listSkipped(backupResult, r.skipped);
}
const savedRestore = sessionStorage.getItem('restoreResult');
if (savedRestore) {
  sessionStorage.removeItem('restoreResult');
  showRestoreResult(JSON.parse(savedRestore));
}

// --- Tab Session Manager import ---
file.addEventListener('change', async () => {
  const f = file.files[0];
  if (f) await run(await f.text(), false);
  file.value = '';
});

async function run(text, force) {
  const r = await withProgress(progress, result, { type: 'import', text, force });
  if (r?.error) { result.textContent = r.error; return; }
  if (r?.needsConfirm) {
    if (confirm('This session was already imported. Import it again? Its tabs will be duplicated.')) return run(text, true);
    result.textContent = 'Import cancelled.';
    return;
  }
  result.textContent = `${r.created} tabs in ${r.workspaces} workspaces, ${r.skipped.length} skipped.`;
  listSkipped(result, r.skipped);
}
