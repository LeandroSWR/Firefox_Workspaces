// Which tabs to unload when idle, and what "keep loaded" protects (a tab, a site, a workspace).

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// One site per line: a host or a full address. Lower-cased, "www." dropped, junk and repeats skipped.
export function parseSites(input) {
    const lines = Array.isArray(input)
        ? input
        : String(input ?? "").split(/\r?\n/);
    const out = [];
    for (const line of lines) {
        if (typeof line !== "string") continue;
        let s = line.trim().toLowerCase();
        if (!s) continue;
        try {
            if (s.includes("://")) s = new URL(s).hostname;
        } catch {
            continue;
        }
        s = s.split("/")[0].replace(/^www\./, "");
        if (HOST.test(s) && !out.includes(s)) out.push(s);
    }
    return out;
}

// A site also covers its subdomains: "example.com" keeps mail.example.com, not notexample.com.
export function siteMatches(url, sites = []) {
    let host;
    try {
        host = new URL(url).hostname.toLowerCase();
    } catch {
        return false;
    }
    if (!host) return false;
    return sites.some((s) => host === s || host.endsWith("." + s));
}

// keepAudible (on unless turned off): tabs playing audio count as kept too.
export function isKept(
    tab,
    { sites = [], keptWs = new Set(), keepAudible = true } = {},
) {
    return (
        !!tab.keep ||
        (keepAudible && !!tab.audible) ||
        keptWs.has(tab.ws) ||
        siteMatches(tab.url, sites)
    );
}

// When a tab's idle clock started, or 0 if it doesn't take part.
// - Other workspaces: from when you left the workspace or last viewed the tab, whichever is later,
//   so switching back within the limit finds everything still loaded.
// - Workspaces open in a window: only with `everywhere`, from the tab's last view.
// - Pinned tabs show in every workspace: only with `pinned`, from their last view.
function idleSince(t, { pinned, everywhere, openWs, leftAt }) {
    const viewed = t.lastAccessed || 0;
    if (t.pinned) return pinned ? viewed : 0;
    if (openWs.has(t.ws)) return everywhere ? viewed : 0;
    return Math.max(viewed, leftAt.get(t.ws) || 0);
}

// Tabs idle for `minutes` (0 = off). Never the tab you're looking at in any window,
// tabs already unloaded, or kept tabs (which by default include tabs playing audio).
export function idleCandidates(
    tabs,
    now,
    {
        minutes = 0,
        pinned = false,
        everywhere = false,
        openWs = new Set(),
        leftAt = new Map(),
        ...keep
    } = {},
) {
    if (!(minutes > 0)) return [];
    const limit = minutes * 60000;
    const scope = { pinned, everywhere, openWs, leftAt };
    return tabs
        .filter((t) => {
            if (t.active || t.discarded || isKept(t, keep))
                return false;
            const since = idleSince(t, scope);
            return since > 0 && now - since >= limit;
        })
        .map((t) => t.id);
}
