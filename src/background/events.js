// Startup reconcile and all tab/window event handlers.
import {
    state,
    knownWs,
    firstWs,
    upsertTab,
    tabsOfWs,
    notifyChanged,
} from "./state.js";
import { getTabWs, setTabWs, getWindowWs, getTabKeep } from "./store.js";
import { applyVisibility, scheduleVisibility } from "./visibility.js";
import { updateSuccession } from "./succession.js";
import { setCurrent, discardWorkspace } from "./switcher.js";

const removed = new Set(); // tab ids closed while their onCreated handler was still awaiting

// Registers a normal window (popups such as our editor are ignored). Returns false for non-normal windows.
async function ensureWindow(windowId) {
    if (state.windowWs.has(windowId)) return true;
    const win = await browser.windows.get(windowId).catch(() => null);
    if (!win || win.type !== "normal") return false;
    let ws = await getWindowWs(windowId);
    if (!knownWs(ws)) {
        const fromFocused = state.windowWs.get(state.lastFocusedWindow);
        ws = knownWs(fromFocused) ? fromFocused : firstWs();
    }
    setCurrent(windowId, ws);
    return true;
}

export async function reconcile() {
    const windows = await browser.windows.getAll({
        populate: true,
        windowTypes: ["normal"],
    });
    for (const win of windows) {
        let ws = await getWindowWs(win.id);
        if (!knownWs(ws)) ws = firstWs();
        const values = await Promise.all(win.tabs.map((t) => getTabWs(t.id)));
        const keeps = await Promise.all(win.tabs.map((t) => getTabKeep(t.id)));
        win.tabs.forEach((tab, i) => {
            let tws = values[i];
            if (!knownWs(tws)) {
                tws = ws;
                setTabWs(tab.id, tws);
            }
            upsertTab(tab, tws).keep = keeps[i];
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
    state.lastFocusedWindow =
        (windows.find((w) => w.focused) || windows[0])?.id ?? null;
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
    const entry = upsertTab(tab, ws);
    entry.keep = await getTabKeep(tab.id); // restored and undo-closed tabs keep their mark
    if (tab.active && !tab.pinned && ws !== state.windowWs.get(tab.windowId))
        setCurrent(tab.windowId, ws);
    scheduleVisibility(tab.windowId);
    updateSuccession(tab.windowId);
    notifyChanged();
}

async function workspaceIsEmpty(windowId, ws) {
    const live = new Set(
        (await browser.tabs.query({ windowId })).map((t) => t.id),
    );
    return !tabsOfWs(windowId, ws).some((t) => live.has(t.id) && !t.pinned);
}

export async function onTabActivated({ tabId, previousTabId, windowId }) {
    if (!state.windowWs.has(windowId)) return;
    const now = Date.now();
    for (const t of state.tabs.values())
        if (t.windowId === windowId && t.active) {
            t.active = false;
            t.lastAccessed = now; // last viewed just now: the idle timer counts from here
        }
    const tab = state.tabs.get(tabId);
    if (!tab) return; // brand-new tab: onTabCreated handles it
    tab.active = true;
    tab.lastAccessed = Date.now();
    const current = state.windowWs.get(windowId);
    if (!tab.pinned && tab.ws !== current) {
        // previousTabId is undefined when the previously active tab was closed.
        if (
            previousTabId === undefined &&
            (await workspaceIsEmpty(windowId, current))
        ) {
            await browser.tabs
                .create({ windowId, active: true })
                .catch(() => {}); // stay in this workspace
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
    for (const k of ["hidden", "pinned", "audible", "discarded", "url"])
        if (k in change) t[k] = change[k];
    if ("pinned" in change) {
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
    if (t.ws !== ws) {
        t.ws = ws;
        setTabWs(tabId, ws);
    }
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
    state.stripAt.delete(windowId);
    for (const [id, t] of state.tabs)
        if (t.windowId === windowId) state.tabs.delete(id);
    notifyChanged();
}

export function onWindowFocusChanged(windowId) {
    if (state.windowWs.has(windowId)) state.lastFocusedWindow = windowId;
}
