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
    const rows = plan.tabs.map((row) => ({ ...row, ws: idByName.get(row.workspaceName) }));
    const created = await openTabs(windowId, rows, skipped, onProgress);

    state.importedSessions = [
        ...new Set([...state.importedSessions, ...plan.fingerprints]),
    ];
    await saveImportedSessions(state.importedSessions);
    await finishOpening(windowId);
    return { created, workspaces: plan.workspaces.length, skipped };
}

// Opens rows ({ url, title, ws, pinned? }) as unloaded tabs in their workspaces. Failures go to skipped.
// Pinned tabs can't be created unloaded, so those load. Returns how many tabs were created.
export async function openTabs(windowId, rows, skipped, onProgress = () => {}) {
    let created = 0;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
            const props = { windowId, url: row.url, active: false };
            if (row.pinned) props.pinned = true;
            else {
                props.discarded = true;
                if (row.title) props.title = row.title;
            }
            const tab = await browser.tabs.create(props);
            upsertTab(tab, row.ws).claimed = true; // onTabCreated must not reassign it
            setTabWs(tab.id, row.ws);
            created++;
        } catch (err) {
            skipped.push({ ...row, reason: String(err?.message || err) });
        }
        if (i % 10 === 0 || i === rows.length - 1) onProgress(i + 1, rows.length);
        if (i % 50 === 49) await applyVisibility(windowId); // keep the tab bar from filling up mid-import
    }
    return created;
}

export async function finishOpening(windowId) {
    await applyVisibility(windowId);
    updateSuccession(windowId);
    notifyChanged();
}
