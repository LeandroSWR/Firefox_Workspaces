// Where to open a popup window (editor, search) so it looks like it slides out of the strip.
// `strip` is the strip's offset inside its browser window, as the sidebar reports it:
// { dx, dy, w } in the same pixels as windows.get(). Without it, assume a slim strip on the left.

const GAP = 2;
const FALLBACK = { dx: 0, dy: 90, w: 48 };

export function dockPlacement(parent, strip, { width, height }) {
    const s = strip || FALLBACK;
    const stripLeft = parent.left + s.dx;
    // A strip in the right half of the window is a right-hand sidebar: open to its left.
    const onRight = s.dx + s.w / 2 > parent.width / 2;
    const left = onRight ? stripLeft - width - GAP : stripLeft + s.w + GAP;
    const bottom = parent.top + parent.height;
    const top = Math.max(parent.top, Math.min(parent.top + s.dy, bottom - height));
    return { left: Math.round(left), top: Math.round(top) };
}
