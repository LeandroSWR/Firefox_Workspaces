// Entry point: init, deferred event wiring (events wait for reconcile), messages, commands.
import { state, countsByWs } from "./state.js";
import { loadAll, saveWorkspaces } from "./store.js";
import { createWorkspace, stepWorkspace } from "../lib/model.js";
import {
    reconcile,
    onTabCreated,
    onTabActivated,
    onTabUpdated,
    onTabRemoved,
    onTabAttached,
    onTabDetached,
    onWindowCreated,
    onWindowRemoved,
    onWindowFocusChanged,
} from "./events.js";
import { switchTo, moveTabsTo, focusTab } from "./switcher.js";
import { rebuildMenus, onMenuClicked, onMenuShown } from "./menus.js";
import * as ops from "./ops.js";
import { runImport } from "./import-run.js";
import { exportBackup, runRestore } from "./backup-run.js";
import { ImportError } from "../lib/importer.js";
import { startIdleTimer } from "./idle.js";

async function init() {
    Object.assign(state, await loadAll());
    if (!state.workspaces.length) {
        state.workspaces = createWorkspace([], "Main");
        await saveWorkspaces(state.workspaces);
    }
    await rebuildMenus();
    await reconcile();
}

const ready = init();
ready.then(startIdleTimer);

// Events that arrive before reconcile finishes are queued (in order) behind `ready`.
const after =
    (fn) =>
    (...args) =>
        ready
            .then(() => fn(...args))
            .catch((err) => console.error("[workspaces-strip]", err));

browser.tabs.onCreated.addListener(after(onTabCreated));
browser.tabs.onActivated.addListener(after(onTabActivated));
browser.tabs.onUpdated.addListener(after(onTabUpdated), {
    properties: ["hidden", "pinned", "audible", "discarded", "url"],
});
browser.tabs.onRemoved.addListener(after(onTabRemoved));
browser.tabs.onAttached.addListener(after(onTabAttached));
browser.tabs.onDetached.addListener(after(onTabDetached));
browser.windows.onCreated.addListener(after(onWindowCreated));
browser.windows.onRemoved.addListener(after(onWindowRemoved));
browser.windows.onFocusChanged.addListener(after(onWindowFocusChanged));
browser.menus.onClicked.addListener(after(onMenuClicked));
browser.menus.onShown.addListener(after(onMenuShown));

browser.commands.onCommand.addListener(
    after(async (command) => {
        const win = await browser.windows.getLastFocused({
            windowTypes: ["normal"],
        });
        const next = stepWorkspace(
            state.workspaces,
            state.windowWs.get(win.id),
            command === "next-workspace" ? 1 : -1,
        );
        if (next) await switchTo(win.id, next);
    }),
);

const handlers = {
    getState: ({ windowId }) => ({
        workspaces: state.workspaces,
        current: state.windowWs.get(windowId) ?? null,
        counts: countsByWs(),
        settings: state.settings,
    }),
    switch: ({ windowId, id }) => switchTo(windowId, id),
    listTabs: () => listTabs(),
    focusTab: ({ tabId }) => focusTab(tabId),
    openSearch: ({ windowId }) => ops.openSearch(windowId),
    create: ({ windowId, name, icon, color, iconColor, bgStyle, keepLoaded }) =>
        ops.createWs(windowId, {
            name,
            icon,
            color,
            iconColor,
            bgStyle,
            keepLoaded,
        }),
    update: ({ id, name, icon, color, iconColor, bgStyle, keepLoaded }) =>
        ops.updateWs(id, { name, icon, color, iconColor, bgStyle, keepLoaded }),
    reorder: ({ id, beforeId }) => ops.reorderWs(id, beforeId),
    delete: ({ id, mode, targetId }) => ops.deleteWs(id, { mode, targetId }),
    openEditor: (msg) => ops.openEditor(msg),
    setSettings: ({ settings }) => ops.setSettings(settings),
    import: ({ text, force }, sender) =>
        withImportWindow(sender, (windowId, onProgress) =>
            runImport(text, windowId, { force, onProgress }),
        ),
    exportBackup: () => exportBackup(),
    restoreBackup: ({ text }, sender) =>
        withImportWindow(sender, (windowId, onProgress) =>
            runRestore(text, windowId, { onProgress }),
        ),
};

// Tab search: every tab we track (normal windows), with what the popup shows.
async function listTabs() {
    const tabs = await browser.tabs.query({});
    return tabs
        .filter((t) => state.tabs.has(t.id))
        .map((t) => ({
            id: t.id,
            windowId: t.windowId,
            title: t.title,
            url: t.url,
            favIconUrl: t.favIconUrl,
            pinned: t.pinned,
            lastAccessed: t.lastAccessed,
            ws: state.tabs.get(t.id).ws,
        }));
}

// Tabs from an import or restore open in the options page's window; bad files become { error }.
async function withImportWindow(sender, run) {
    const windowId =
        sender.tab?.windowId ??
        (await browser.windows.getLastFocused({ windowTypes: ["normal"] })).id;
    const onProgress = (done, total) =>
        browser.runtime
            .sendMessage({ type: "importProgress", done, total })
            .catch(() => {});
    try {
        return await run(windowId, onProgress);
    } catch (err) {
        if (err instanceof ImportError) return { error: err.message };
        throw err;
    }
}

browser.runtime.onMessage.addListener((msg, sender) => {
    const fn = handlers[msg?.type];
    if (!fn) return undefined; // e.g. our own 'changed' broadcasts
    if (msg.strip && Number.isFinite(msg.strip.dx))
        state.stripAt.set(msg.windowId, msg.strip);
    return ready.then(() => fn(msg, sender));
});

// Handy for manual testing from the background console (about:debugging → Inspect).
globalThis.wsDebug = { state, switchTo, moveTabsTo, ops };
