// "Move to workspace" in the tab context menu, and the strip's own right-click items.
import { state } from "./state.js";
import { moveTabsTo } from "./switcher.js";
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

export async function onMenuClicked(info, tab) {
    const id = String(info.menuItemId);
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
