// Pure parsing of Tab Session Manager exports into an import plan.

export class ImportError extends Error {}

const BLOCKED =
    /^(about|chrome|opera|file|javascript|data|view-source|resource|moz-extension|chrome-extension|edge|vivaldi|brave):/i;

export function isOpenable(url) {
    if (typeof url !== "string" || !url) return false;
    if (url === "about:blank") return true;
    return !BLOCKED.test(url);
}

export function parseTsmExport(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new ImportError("This file is not valid JSON.");
    }
    const sessions = Array.isArray(data) ? data : [data];
    const valid = sessions.filter(
        (s) =>
            s &&
            typeof s === "object" &&
            s.windows &&
            typeof s.windows === "object",
    );
    if (!valid.length) {
        throw new ImportError(
            "This is not a Tab Session Manager export (no sessions with windows found).",
        );
    }
    return valid;
}

export function buildImportPlan(sessions) {
    const order = new Map(); // workspace name -> { minId, firstSeen }
    const rows = [];
    const skipped = [];
    let seq = 0;

    for (const session of sessions) {
        const fallback =
            (typeof session.name === "string" && session.name.trim()) ||
            "Imported";
        for (const win of Object.values(session.windows)) {
            if (!win || typeof win !== "object") continue;
            const tabs = Object.values(win)
                .filter((t) => t && typeof t === "object")
                .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
            for (const tab of tabs) {
                const hasWs =
                    typeof tab.workspaceName === "string" &&
                    tab.workspaceName.trim() !== "";
                const name = hasWs ? tab.workspaceName.trim() : fallback;
                const wsNum =
                    hasWs && Number.isFinite(Number(tab.workspaceId))
                        ? Number(tab.workspaceId)
                        : Infinity;
                const seen = order.get(name);
                if (!seen) order.set(name, { minId: wsNum, firstSeen: seq });
                else if (wsNum < seen.minId) seen.minId = wsNum;

                const title = typeof tab.title === "string" ? tab.title : "";
                if (isOpenable(tab.url))
                    rows.push({
                        url: tab.url,
                        title,
                        workspaceName: name,
                        seq,
                    });
                else
                    skipped.push({
                        url: String(tab.url ?? ""),
                        title,
                        workspaceName: name,
                    });
                seq++;
            }
        }
    }

    // Infinity - Infinity is NaN (falsy), so fallback workspaces fall through to first-seen order.
    const workspaces = [...order.entries()]
        .sort(
            (a, b) =>
                a[1].minId - b[1].minId || a[1].firstSeen - b[1].firstSeen,
        )
        .map(([name]) => name);
    const rank = new Map(workspaces.map((n, i) => [n, i]));
    const tabs = rows
        .sort(
            (a, b) =>
                rank.get(a.workspaceName) - rank.get(b.workspaceName) ||
                a.seq - b.seq,
        )
        .map(({ url, title, workspaceName }) => ({
            url,
            title,
            workspaceName,
        }));
    const fingerprints = sessions.map((s) => `${s.id ?? ""}|${s.date ?? ""}`);

    return { workspaces, tabs, skipped, fingerprints };
}
