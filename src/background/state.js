// In-memory model of workspaces, settings, tabs and windows. Source of truth for every decision.
import { isKnown } from "../lib/model.js";

export const state = {
    workspaces: [],
    settings: { unloadOnLeave: true },
    importedSessions: [],
    tabs: new Map(), // tabId -> { id, windowId, ws, url, hidden, pinned, audible, discarded, active, lastAccessed, claimed, keep }
    windowWs: new Map(), // windowId -> current workspace id (normal windows only)
    lastFocusedWindow: null,
    wsLeftAt: new Map(), // workspace id -> when a window last switched away from it (idle unloading)
    stripAt: new Map(), // windowId -> { dx, dy, w }: where that window's strip is (see lib/dock.js)
};

export const knownWs = (id) => isKnown(state.workspaces, id);
export const firstWs = () => state.workspaces[0]?.id ?? null;

export function upsertTab(tab, ws) {
    const prev = state.tabs.get(tab.id);
    const entry = {
        id: tab.id,
        windowId: tab.windowId,
        ws,
        url: tab.url || "",
        hidden: !!tab.hidden,
        pinned: !!tab.pinned,
        audible: !!tab.audible,
        discarded: !!tab.discarded,
        active: !!tab.active,
        lastAccessed: tab.lastAccessed || 0,
        claimed: prev?.claimed || false,
        keep: prev?.keep || false, // "Keep this tab loaded" (lib/unload.js)
    };
    state.tabs.set(tab.id, entry);
    return entry;
}

export function tabsInWindow(windowId) {
    const out = [];
    for (const t of state.tabs.values())
        if (t.windowId === windowId) out.push(t);
    return out;
}

export const tabsOfWs = (windowId, ws) =>
    tabsInWindow(windowId).filter((t) => t.ws === ws);

export function countsByWs() {
    const counts = {};
    for (const t of state.tabs.values()) counts[t.ws] = (counts[t.ws] || 0) + 1;
    return counts;
}

let notifyTimer = null;
export function notifyChanged() {
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
        browser.runtime.sendMessage({ type: "changed" }).catch(() => {}); // no listener open is fine
    }, 50);
}
