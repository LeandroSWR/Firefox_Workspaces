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
