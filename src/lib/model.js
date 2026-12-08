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
