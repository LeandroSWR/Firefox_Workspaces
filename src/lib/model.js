// Pure workspace-list operations. No browser APIs here: unit-tested with node --test.
import { isPresetIcon } from "./icons.js";

export const PALETTE = [
    "#e5484d",
    "#f76b15",
    "#ffc53d",
    "#46a758",
    "#12a594",
    "#0090ff",
    "#6e56cf",
    "#d6409f",
    "#8d8d8d",
    "#a18072",
];

const HEX = /^#[0-9a-f]{6}$/i;

export const DEFAULT_ICON_COLOR = "#ffffff";
const MAX_ICON_CODE_POINTS = 16; // room for ZWJ emoji sequences

const validCircle = (c) => c === "transparent" || HEX.test(c || "");

function validIcon(icon) {
    if (!icon) return false;
    if (icon.startsWith("lucide:")) return isPresetIcon(icon);
    return Array.from(icon).length <= MAX_ICON_CODE_POINTS;
}

// Background drawn as a filled shape or as an outline in the background color.
export const BG_STYLES = ["fill", "outline"];
export const isOutline = (ws) => ws?.bgStyle === "outline";

export const iconColorOf = (ws) =>
    HEX.test(ws?.iconColor || "") ? ws.iconColor : DEFAULT_ICON_COLOR;

export function makeId() {
    return (
        "ws-" +
        Date.now().toString(36) +
        "-" +
        Math.random().toString(36).slice(2, 8)
    );
}

export function defaultIcon(name) {
    const first = Array.from((name || "").trim())[0];
    return first ? first.toUpperCase() : "?";
}

export function createWorkspace(list, name, id = makeId()) {
    const clean = (name || "").trim() || "Workspace";
    const ws = {
        id,
        name: clean,
        icon: defaultIcon(clean),
        color: PALETTE[list.length % PALETTE.length],
    };
    return [...list, ws];
}

export function updateWorkspace(
    list,
    id,
    { name, icon, color, iconColor, bgStyle, keepLoaded } = {},
) {
    return list.map((w) => {
        if (w.id !== id) return w;
        const n = (name || "").trim();
        const i = (icon || "").trim();
        const next = {
            ...w,
            name: n || w.name,
            icon: validIcon(i) ? i : w.icon,
            color: validCircle(color) ? color : w.color,
        };
        if (HEX.test(iconColor || "")) next.iconColor = iconColor; // absent stays absent (reads as white)
        if (BG_STYLES.includes(bgStyle)) next.bgStyle = bgStyle; // absent reads as 'fill'
        if (keepLoaded === true) next.keepLoaded = true; // never unloaded by the add-on
        else if (keepLoaded === false) delete next.keepLoaded;
        return next;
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
    if (list.length <= 1) throw new Error("Cannot delete the last workspace");
    return list.filter((w) => w.id !== id);
}

export function neighbourOf(list, id) {
    const i = list.findIndex((w) => w.id === id);
    if (i < 0 || list.length < 2) return null;
    return (i < list.length - 1 ? list[i + 1] : list[i - 1]).id;
}

export function stepWorkspace(list, id, delta) {
    if (!list.length) return null;
    const i = Math.max(
        0,
        list.findIndex((w) => w.id === id),
    );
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

// Text for the tab-count badge on a workspace circle ('' hides the badge).
export function badgeText(count) {
    if (!count) return "";
    return count > 999 ? "999+" : String(count);
}

export function isKnown(list, id) {
    return list.some((w) => w.id === id);
}
