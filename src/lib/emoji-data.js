// Pure parsing of Unicode's emoji-test.txt, and name search over the result.

const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]/u;
const LINE = /^[0-9A-F ]+;\s*fully-qualified\s*#\s*(\S+)\s+E(\d+\.\d+)\s+(.+)$/;

export function parseEmojiTest(text) {
    const groups = [];
    let current = null;
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        const group = line.match(/^# group: (.+)$/);
        if (group) {
            current =
                group[1] === "Component" ? null : { name: group[1], emoji: [] };
            if (current) groups.push(current);
            continue;
        }
        if (!current || !line || line.startsWith("#")) continue;
        const m = line.match(LINE);
        if (!m || SKIN_TONE.test(m[1])) continue;
        current.emoji.push([m[1], m[3], Number(m[2])]); // [char, name, emoji version]
    }
    return groups;
}

export function searchEmoji(groups, query, limit = 200) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const found = [];
    for (const g of groups) {
        for (const e of g.emoji) {
            const name = e[1].toLowerCase();
            if (words.every((w) => name.includes(w))) {
                found.push(e);
                if (found.length >= limit) return found;
            }
        }
    }
    return found;
}
