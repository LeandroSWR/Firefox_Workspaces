// Pure backup format: build, parse (validate) and plan a restore. No browser APIs here.
import { ImportError, isOpenable } from "./importer.js";
import { createWorkspace, updateWorkspace } from "./model.js";

export const BACKUP_FORMAT = "workspaces-strip-backup";
export const BACKUP_VERSION = 1;

// tabs: [{ url, title, pinned, ws }] where ws is a workspace id.
export function buildBackup({ workspaces, settings, tabs }, now = new Date()) {
    return {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: now.toISOString(),
        settings,
        workspaces,
        tabs,
    };
}

// A workspace from a file, rebuilt through the model so bad names/icons/colors fall back to defaults.
function cleanWorkspace(w) {
    if (!w || typeof w !== "object" || typeof w.id !== "string" || !w.id) return null;
    const [base] = createWorkspace([], typeof w.name === "string" ? w.name : "", w.id);
    const [ws] = updateWorkspace([base], w.id, w);
    return ws;
}

export function parseBackup(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new ImportError("This file is not valid JSON.");
    }
    if (!data || data.format !== BACKUP_FORMAT || !Array.isArray(data.workspaces)) {
        throw new ImportError("This is not a Workspaces Strip backup.");
    }
    if (data.version !== BACKUP_VERSION) {
        throw new ImportError(
            `This backup is version ${data.version}; this add-on reads version ${BACKUP_VERSION}.`,
        );
    }
    const workspaces = data.workspaces.map(cleanWorkspace).filter(Boolean);
    const ids = new Set(workspaces.map((w) => w.id));
    const tabs = (Array.isArray(data.tabs) ? data.tabs : [])
        .filter((t) => t && typeof t.url === "string" && t.url && ids.has(t.ws))
        .map((t) => ({
            url: t.url,
            title: typeof t.title === "string" ? t.title : "",
            pinned: !!t.pinned,
            ws: t.ws,
        }));
    const settings =
        data.settings && typeof data.settings === "object" && !Array.isArray(data.settings)
            ? data.settings
            : {};
    return { workspaces, tabs, settings };
}

// current: this browser's workspaces. openUrls: Map(local ws id -> Set of urls already open there).
// Returns the merged workspace list and the tabs to open (with local ws ids).
export function planRestore(current, backup, openUrls, makeId) {
    let list = [...current];
    const localId = new Map(); // backup id -> local id
    let added = 0;
    for (const w of backup.workspaces) {
        const match =
            list.find((l) => l.id === w.id) ?? list.find((l) => l.name === w.name);
        if (match) {
            list = updateWorkspace(list, match.id, w); // restore its look and name
            localId.set(w.id, match.id);
        } else {
            const id = list.some((l) => l.id === w.id) ? makeId() : w.id;
            const { id: _, ...look } = w;
            list = [...list, { ...look, id }];
            localId.set(w.id, id);
            added++;
        }
    }

    const tabs = [];
    const skipped = [];
    let alreadyOpen = 0;
    const seen = new Map([...openUrls].map(([k, v]) => [k, new Set(v)]));
    for (const t of backup.tabs) {
        const ws = localId.get(t.ws);
        if (!isOpenable(t.url)) {
            skipped.push({ ...t, ws });
            continue;
        }
        if (!seen.has(ws)) seen.set(ws, new Set());
        if (seen.get(ws).has(t.url)) {
            alreadyOpen++;
            continue;
        }
        seen.get(ws).add(t.url);
        tabs.push({ ...t, ws });
    }
    return { workspaces: list, tabs, skipped, alreadyOpen, added };
}
