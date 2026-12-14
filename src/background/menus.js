// "Move to workspace" and "Keep this tab loaded" in the tab context menu, and the strip's own right-click items.
import { state } from "./state.js";
import { moveTabsTo } from "./switcher.js";
import { setTabKeep } from "./store.js";
import { menuLabel } from "../lib/icons.js";

const SIDEBAR_URL = browser.runtime.getURL("sidebar/sidebar.html");

export async function rebuildMenus() {
    await browser.menus.removeAll();
    browser.menus.create({
        id: "move",
        title: "Move to workspace",
        contexts: ["tab"],
    });
    for (const ws of state.workspaces) {
        browser.menus.create({
            id: "move:" + ws.id,
            parentId: "move",
            title: menuLabel(ws),
            contexts: ["tab"],
        });
    }
    browser.menus.create({
        id: "keep",
        title: "Keep this tab loaded",
        type: "checkbox",
        contexts: ["tab"],
    });
    // Shown only when the strip calls menus.overrideContext on a workspace button.
    browser.menus.create({
        id: "ctx:edit",
        title: "Edit…",
        contexts: ["all"],
        viewTypes: ["sidebar"],
        documentUrlPatterns: [SIDEBAR_URL + "*"],
    });
    browser.menus.create({
        id: "ctx:delete",
        title: "Delete…",
        contexts: ["all"],
        viewTypes: ["sidebar"],
        documentUrlPatterns: [SIDEBAR_URL + "*"],
    });
}

// The checkbox shows the right-clicked tab's own state.
export async function onMenuShown(info, tab) {
    if (!tab || !info.contexts.includes("tab")) return;
    await browser.menus.update("keep", {
        checked: !!state.tabs.get(tab.id)?.keep,
    });
    await browser.menus.refresh();
}

export async function onMenuClicked(info, tab) {
    const id = String(info.menuItemId);
    if (id === "keep" && tab) {
        const t = state.tabs.get(tab.id);
        if (t) t.keep = !!info.checked;
        await setTabKeep(tab.id, !!info.checked);
        return;
    }
    if (!id.startsWith("move:") || !tab) return; // ctx:* items are handled by the sidebar page
    const ws = id.slice("move:".length);
    let ids = [tab.id];
    if (tab.highlighted) {
        ids = (
            await browser.tabs.query({
                windowId: tab.windowId,
                highlighted: true,
            })
        ).map((t) => t.id);
    }
    await moveTabsTo(ids, ws);
}
