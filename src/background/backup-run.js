// Backup export (workspaces, settings, every tab) and restore (merge workspaces, reopen tabs unloaded).
import { buildBackup, parseBackup, planRestore } from "../lib/backup.js";
import { makeId } from "../lib/model.js";
import { state } from "./state.js";
import { saveWorkspaces } from "./store.js";
import { rebuildMenus } from "./menus.js";
import { setSettings } from "./ops.js";
import { openTabs, finishOpening } from "./import-run.js";

const NOT_ALLOWED = "Firefox does not let extensions open this address";

// Tabs in workspace order: by window, then tab-bar position (hidden tabs included).
async function tabRows() {
    const all = await browser.tabs.query({});
    all.sort((a, b) => a.windowId - b.windowId || a.index - b.index);
    return all
        .filter((t) => state.tabs.get(t.id)?.ws)
        .map((t) => ({
            url: t.url,
            title: t.title || "",
            pinned: !!t.pinned,
            ws: state.tabs.get(t.id).ws,
        }));
}

export async function exportBackup() {
    return buildBackup({
        workspaces: state.workspaces,
        settings: state.settings,
        tabs: await tabRows(),
    });
}

export async function runRestore(text, windowId, { onProgress = () => {} } = {}) {
    const backup = parseBackup(text); // throws ImportError on bad files

    const openUrls = new Map();
    for (const row of await tabRows()) {
        if (!openUrls.has(row.ws)) openUrls.set(row.ws, new Set());
        openUrls.get(row.ws).add(row.url);
    }
    const plan = planRestore(state.workspaces, backup, openUrls, makeId);

    state.workspaces = plan.workspaces;
    await saveWorkspaces(state.workspaces);
    await rebuildMenus();
    await setSettings(backup.settings); // validated there; unknown keys are harmless

    const skipped = plan.skipped.map((t) => ({ ...t, reason: NOT_ALLOWED }));
    const created = await openTabs(windowId, plan.tabs, skipped, onProgress);
    await finishOpening(windowId);

    const nameOf = new Map(state.workspaces.map((w) => [w.id, w.name]));
    return {
        created,
        workspaces: backup.workspaces.length,
        added: plan.added,
        alreadyOpen: plan.alreadyOpen,
        skipped: skipped.map((t) => ({ ...t, workspaceName: nameOf.get(t.ws) ?? "" })),
    };
}
