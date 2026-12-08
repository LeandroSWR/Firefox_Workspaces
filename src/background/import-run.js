// Turns an import plan into real (unloaded) tabs assigned to workspaces.
import { parseTsmExport, buildImportPlan } from "../lib/importer.js";
import { makeId, createWorkspace } from "../lib/model.js";
import { state, upsertTab, notifyChanged } from "./state.js";
import { saveWorkspaces, saveImportedSessions, setTabWs } from "./store.js";
import { applyVisibility } from "./visibility.js";
import { updateSuccession } from "./succession.js";
import { rebuildMenus } from "./menus.js";

const NOT_ALLOWED = "Firefox does not let extensions open this address";

export async function runImport(
    text,
    windowId,
    { force = false, onProgress = () => {} } = {},
) {
    const plan = buildImportPlan(parseTsmExport(text)); // throws ImportError on bad files

    if (
        !force &&
        plan.fingerprints.some((f) => state.importedSessions.includes(f))
    ) {
        return { needsConfirm: true };
    }

    // Same-named workspaces are reused; new ones are appended in plan order.
    const idByName = new Map(state.workspaces.map((w) => [w.name, w.id]));
    for (const name of plan.workspaces) {
        if (idByName.has(name)) continue;
        const id = makeId();
        state.workspaces = createWorkspace(state.workspaces, name, id);
        idByName.set(name, id);
    }
    await saveWorkspaces(state.workspaces);
    await rebuildMenus();

    const skipped = plan.skipped.map((s) => ({ ...s, reason: NOT_ALLOWED }));
    let created = 0;
    for (let i = 0; i < plan.tabs.length; i++) {
        const row = plan.tabs[i];
        const ws = idByName.get(row.workspaceName);
        try {
            const props = {
                windowId,
                url: row.url,
                active: false,
                discarded: true,
            };
            if (row.title) props.title = row.title;
            const tab = await browser.tabs.create(props);
            upsertTab(tab, ws).claimed = true; // onTabCreated must not reassign it
            setTabWs(tab.id, ws);
            created++;
        } catch (err) {
            skipped.push({ ...row, reason: String(err?.message || err) });
        }
        if (i % 10 === 0 || i === plan.tabs.length - 1)
            onProgress(i + 1, plan.tabs.length);
        if (i % 50 === 49) await applyVisibility(windowId); // keep the tab bar from filling up mid-import
    }

    state.importedSessions = [
        ...new Set([...state.importedSessions, ...plan.fingerprints]),
    ];
    await saveImportedSessions(state.importedSessions);
    await applyVisibility(windowId);
    updateSuccession(windowId);
    notifyChanged();
    return { created, workspaces: plan.workspaces.length, skipped };
}
