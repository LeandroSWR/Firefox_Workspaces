// Persistence: storage.local for workspaces/settings, sessions values for tab and window membership.

const DEFAULT_SETTINGS = {
    unloadOnLeave: true,
    sidebarColor: null,
    showTabCount: false,
    tabCountCurrentOnly: false,
    workspaceShape: "circle",
    idleUnloadMinutes: 0, // 0 = off
    idleUnloadPinned: false,
    idleUnloadEverywhere: false, // also the workspaces open in a window
    keepSites: [],
    keepAudible: true, // tabs playing audio are never unloaded
}; // shape: 'circle' | 'square' // null = follow the Firefox theme

export async function loadAll() {
    const got = await browser.storage.local.get([
        "workspaces",
        "settings",
        "importedSessions",
    ]);
    return {
        workspaces: Array.isArray(got.workspaces) ? got.workspaces : [],
        settings: { ...DEFAULT_SETTINGS, ...(got.settings || {}) },
        importedSessions: Array.isArray(got.importedSessions)
            ? got.importedSessions
            : [],
    };
}

export const saveWorkspaces = (workspaces) =>
    browser.storage.local.set({ workspaces });
export const saveSettings = (settings) =>
    browser.storage.local.set({ settings });
export const saveImportedSessions = (importedSessions) =>
    browser.storage.local.set({ importedSessions });

export async function getTabWs(tabId) {
    try {
        return await browser.sessions.getTabValue(tabId, "ws");
    } catch {
        return undefined;
    }
}
export function setTabWs(tabId, ws) {
    return browser.sessions.setTabValue(tabId, "ws", ws).catch(() => {});
}
// "Keep this tab loaded" survives restarts like the workspace does.
export async function getTabKeep(tabId) {
    try {
        return !!(await browser.sessions.getTabValue(tabId, "keep"));
    } catch {
        return false;
    }
}
export function setTabKeep(tabId, keep) {
    const done = keep
        ? browser.sessions.setTabValue(tabId, "keep", true)
        : browser.sessions.removeTabValue(tabId, "keep");
    return done.catch(() => {});
}

export async function getWindowWs(windowId) {
    try {
        return await browser.sessions.getWindowValue(windowId, "ws");
    } catch {
        return undefined;
    }
}
export function setWindowWs(windowId, ws) {
    return browser.sessions.setWindowValue(windowId, "ws", ws).catch(() => {});
}
