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

async function commit() {
    await saveWorkspaces(state.workspaces);
    await rebuildMenus();
    notifyChanged();
}

export async function createWs(
    windowId,
    { name, icon, color, iconColor, bgStyle } = {},
) {
    const id = makeId();
    state.workspaces = updateWorkspace(
        createWorkspace(state.workspaces, name, id),
        id,
        { icon, color, iconColor, bgStyle },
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
    for (const k of ["unloadOnLeave", "showTabCount", "tabCountCurrentOnly"])
        if (k in clean) clean[k] = !!clean[k];
    if (
        "workspaceShape" in clean &&
        !["circle", "square"].includes(clean.workspaceShape)
    )
        delete clean.workspaceShape;
    state.settings = { ...state.settings, ...clean };
    await saveSettings(state.settings);
    notifyChanged();
}

export async function openEditor({ mode, id, windowId }) {
    const params = new URLSearchParams({ mode, windowId: String(windowId) });
    if (id) params.set("id", id);
    await browser.windows.create({
        type: "popup",
        url: browser.runtime.getURL("edit/edit.html?" + params),
        width: 400,
        height: mode === "delete" ? 260 : 540,
    });
}
