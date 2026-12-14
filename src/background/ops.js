// Create / update / reorder / delete workspaces, settings, and opening the editor popup.
import { state, knownWs, notifyChanged } from "./state.js";
import { saveWorkspaces, saveSettings } from "./store.js";
import {
    makeId,
    createWorkspace,
    updateWorkspace,
    moveWorkspaceBefore,
    deleteWorkspace,
    neighbourOf,
} from "../lib/model.js";
import { switchTo, moveTabsTo } from "./switcher.js";
import { rebuildMenus } from "./menus.js";
import { isHexColor } from "../lib/color.js";
import { dockPlacement } from "../lib/dock.js";
import { parseSites } from "../lib/unload.js";

async function commit() {
    await saveWorkspaces(state.workspaces);
    await rebuildMenus();
    notifyChanged();
}

export async function createWs(
    windowId,
    { name, icon, color, iconColor, bgStyle, keepLoaded } = {},
) {
    const id = makeId();
    state.workspaces = updateWorkspace(
        createWorkspace(state.workspaces, name, id),
        id,
        { icon, color, iconColor, bgStyle, keepLoaded },
    );
    await commit();
    if (windowId != null) await switchTo(windowId, id);
    return id;
}

export async function updateWs(id, changes) {
    state.workspaces = updateWorkspace(state.workspaces, id, changes);
    await commit();
}

export async function reorderWs(id, beforeId) {
    state.workspaces = moveWorkspaceBefore(
        state.workspaces,
        id,
        beforeId ?? null,
    );
    await commit();
}

export async function deleteWs(id, { mode = "move", targetId } = {}) {
    if (state.workspaces.length <= 1 || !knownWs(id)) return;
    const fallback =
        mode === "move" && knownWs(targetId) && targetId !== id
            ? targetId
            : neighbourOf(state.workspaces, id);
    for (const [windowId, ws] of [...state.windowWs]) {
        if (ws === id)
            await switchTo(windowId, fallback, { discardLeft: false });
    }
    const ids = [...state.tabs.values()]
        .filter((t) => t.ws === id)
        .map((t) => t.id);
    if (mode === "move") await moveTabsTo(ids, fallback);
    else if (ids.length) await browser.tabs.remove(ids).catch(() => {});
    state.workspaces = deleteWorkspace(state.workspaces, id);
    await commit();
}

const SETTING_KEYS = [
    "unloadOnLeave",
    "sidebarColor",
    "showTabCount",
    "tabCountCurrentOnly",
    "workspaceShape",
    "idleUnloadMinutes",
    "idleUnloadPinned",
    "idleUnloadEverywhere",
    "keepSites",
    "keepAudible",
];

export async function setSettings(partial) {
    // Only known keys, each validated (settings can also come from a backup file).
    const clean = Object.fromEntries(
        Object.entries(partial || {}).filter(([k]) => SETTING_KEYS.includes(k)),
    );
    if (
        "sidebarColor" in clean &&
        clean.sidebarColor !== null &&
        !isHexColor(clean.sidebarColor)
    )
        delete clean.sidebarColor;
    for (const k of [
        "unloadOnLeave",
        "showTabCount",
        "tabCountCurrentOnly",
        "idleUnloadPinned",
        "idleUnloadEverywhere",
        "keepAudible",
    ])
        if (k in clean) clean[k] = !!clean[k];
    if (
        "workspaceShape" in clean &&
        !["circle", "square"].includes(clean.workspaceShape)
    )
        delete clean.workspaceShape;
    if ("idleUnloadMinutes" in clean) {
        const m = Math.round(Number(clean.idleUnloadMinutes));
        if (Number.isFinite(m) && m >= 0) clean.idleUnloadMinutes = Math.min(m, 10080); // up to a week
        else delete clean.idleUnloadMinutes;
    }
    if ("keepSites" in clean) clean.keepSites = parseSites(clean.keepSites);
    state.settings = { ...state.settings, ...clean };
    await saveSettings(state.settings);
    notifyChanged();
}

let searchWindowId = null;
browser.windows.onRemoved.addListener((id) => {
    if (id === searchWindowId) searchWindowId = null;
});

// Editor and search open as small popup windows docked next to the strip, over the page.
async function openDocked(windowId, url, width, height) {
    const parent = await browser.windows.get(windowId).catch(() => null);
    const place = parent
        ? dockPlacement(parent, state.stripAt.get(windowId), { width, height })
        : {};
    const win = await browser.windows.create({
        type: "popup",
        url: browser.runtime.getURL(url),
        width,
        height,
        ...place,
    });
    // Some Firefox builds ignore the position on create; moving it right after is harmless.
    if (parent && (win.left !== place.left || win.top !== place.top))
        await browser.windows.update(win.id, place).catch(() => {});
    return win;
}

// Tab search; clicking the strip button again while it is open closes it.
export async function openSearch(windowId) {
    if (searchWindowId !== null) {
        await browser.windows.remove(searchWindowId).catch(() => {});
        searchWindowId = null;
        return;
    }
    const win = await openDocked(
        windowId,
        `search/search.html?windowId=${windowId}`,
        460,
        560,
    );
    searchWindowId = win.id;
}

export async function openEditor({ mode, id, windowId }) {
    const params = new URLSearchParams({ mode, windowId: String(windowId) });
    if (id) params.set("id", id);
    await openDocked(
        windowId,
        "edit/edit.html?" + params,
        400,
        mode === "delete" ? 260 : 570,
    );
}
