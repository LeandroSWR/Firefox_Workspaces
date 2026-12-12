// Tab search: every typed word must appear in the title or address; title matches rank first.

export function searchTabs(tabs, query, limit = 50) {
    const words = String(query || "")
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
    const rows = [];
    for (const t of tabs) {
        const title = String(t.title || "").toLowerCase();
        const text = title + " " + String(t.url || "").toLowerCase();
        if (!words.every((w) => text.includes(w))) continue;
        rows.push({ t, inTitle: words.every((w) => title.includes(w)) });
    }
    rows.sort(
        (a, b) =>
            b.inTitle - a.inTitle ||
            (b.t.lastAccessed || 0) - (a.t.lastAccessed || 0),
    );
    return rows.slice(0, limit).map((r) => r.t);
}

// "https://www.example.com/x" -> "example.com"; about: pages keep their name.
export function domainOf(url) {
    try {
        const u = new URL(url);
        if (!u.hostname) return u.protocol + u.pathname;
        return u.hostname.replace(/^www\./, "");
    } catch {
        return "";
    }
}
