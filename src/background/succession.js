// Keeps Firefox's "tab successor" inside the current workspace, so closing a tab stays in it.
import { state, tabsInWindow } from "./state.js";
import { successorFor } from "../lib/visibility.js";

export function updateSuccession(windowId) {
    const tabs = tabsInWindow(windowId);
    const active = tabs.find((t) => t.active);
    if (!active) return;
    const next = successorFor(tabs, state.windowWs.get(windowId), active.id);
    browser.tabs.update(active.id, { successorTabId: next }).catch(() => {});
}
