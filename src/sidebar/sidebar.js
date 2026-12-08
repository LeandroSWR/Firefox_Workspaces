// The strip: renders workspaces for this window and forwards clicks to the background.
import { drawWorkspace, glyph } from '../lib/render-icon.js';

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
    drawWorkspace(b, ws);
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
  }), addButton); // + always sits right under the last workspace
}

addButton.addEventListener('click', () => send({ type: 'openEditor', mode: 'create' }));

const settingsButton = document.getElementById('settings');
settingsButton.append(glyph('settings', 'currentColor'));
settingsButton.addEventListener('click', () => browser.runtime.openOptionsPage());

browser.menus.onClicked.addListener((info) => {
  if (!contextWsId) return; // the right-click happened in another window's strip
  if (info.menuItemId === 'ctx:edit') send({ type: 'openEditor', mode: 'edit', id: contextWsId });
  if (info.menuItemId === 'ctx:delete') send({ type: 'openEditor', mode: 'delete', id: contextWsId });
});
// onHidden can fire before onClicked; the timeout keeps contextWsId until the click handler has run.
browser.menus.onHidden.addListener(() => { setTimeout(() => { contextWsId = null; }, 0); });

browser.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'changed') refresh();
});

refresh();
