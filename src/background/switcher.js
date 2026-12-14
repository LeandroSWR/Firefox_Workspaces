// Switching a window between workspaces, and moving tabs between workspaces.
import {
    state,
    knownWs,
    tabsInWindow,
    tabsOfWs,
    notifyChanged,
} from "./state.js";
import { setWindowWs, setTabWs } from "./store.js";
import { pickMostRecent } from "../lib/model.js";
import { discardCandidates } from "../lib/visibility.js";
import { applyVisibility } from "./visibility.js";
import { updateSuccession } from "./succession.js";
import { keepRules } from "./idle.js";

const tokens = new Map(); // windowId -> number; the newest switch request wins

export function setCurrent(windowId, ws) {
    const prev = state.windowWs.get(windowId);
    if (prev && prev !== ws) state.wsLeftAt.set(prev, Date.now());
    state.windowWs.set(windowId, ws);
    setWindowWs(windowId, ws);
}

export async function discardWorkspace(windowId, ws) {
    const ids = discardCandidates(tabsOfWs(windowId, ws), ws, keepRules());
    if (ids.length) await browser.tabs.discard(ids).catch(() => {});
}

export async function switchTo(
    windowId,
    ws,
    { discardLeft = state.settings.unloadOnLeave, target = null } = {},
) {
    const from = state.windowWs.get(windowId);
    if (from === ws || !knownWs(ws) || !state.windowWs.has(windowId)) return; // unknown ids are ignored
    const token = (tokens.get(windowId) || 0) + 1;
    tokens.set(windowId, token);

    // 1. Mark the target as current first, so onActivated / onCreated see the new workspace.
    setCurrent(windowId, ws);
    // 2. Activate a tab of the target before hiding anything (the active tab can't be hidden):
    //    the requested one (tab search), else the most recently used one.
    const chosen = state.tabs.get(target);
    const tab =
        chosen?.ws === ws && chosen.windowId === windowId
            ? chosen
            : pickMostRecent(tabsOfWs(windowId, ws).filter((t) => !t.pinned));
    if (tab)
        await browser.tabs.update(tab.id, { active: true }).catch(() => {});
    else await browser.tabs.create({ windowId, active: true }).catch(() => {});
    if (tokens.get(windowId) !== token) return; // a newer switch took over
    // 3. One batched show + hide, then successor, then UI.
    await applyVisibility(windowId);
    updateSuccession(windowId);
    notifyChanged();
    // 4. Free memory from the workspace we left.
    if (discardLeft && from) await discardWorkspace(windowId, from);
}

// Tab search: bring a tab to the front, switching its window to the tab's workspace if needed.
export async function focusTab(tabId) {
    const t = state.tabs.get(tabId);
    if (!t) return;
    await browser.windows
        .update(t.windowId, { focused: true })
        .catch(() => {});
    if (t.pinned || t.ws === state.windowWs.get(t.windowId))
        await browser.tabs.update(tabId, { active: true }).catch(() => {});
    else await switchTo(t.windowId, t.ws, { target: tabId });
}

export async function moveTabsTo(tabIds, ws) {
    const windows = new Set();
    for (const id of tabIds) {
        const t = state.tabs.get(id);
        if (!t || t.ws === ws) continue;
        t.ws = ws;
        setTabWs(id, ws);
        windows.add(t.windowId);
    }
    for (const windowId of windows) {
        const current = state.windowWs.get(windowId);
        const active = tabsInWindow(windowId).find((t) => t.active);
        if (active && !active.pinned && active.ws !== current) {
            // The tab being looked at left this workspace: land on another tab of the current one.
            const other = pickMostRecent(
                tabsOfWs(windowId, current).filter((t) => !t.pinned),
            );
            if (other)
                await browser.tabs
                    .update(other.id, { active: true })
                    .catch(() => {});
            else
                await browser.tabs
                    .create({ windowId, active: true })
                    .catch(() => {});
        }
        await applyVisibility(windowId);
        updateSuccession(windowId);
    }
    notifyChanged();
}
