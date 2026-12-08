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
