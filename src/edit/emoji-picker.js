// Emoji picker overlay for the editor: search, category tabs, recents.
import { searchEmoji } from "../lib/emoji-data.js";

const RECENT_MAX = 10;
// Emoji older than this are drawn by every current emoji font; newer ones are checked one by one.
const CHECK_FROM_VERSION = 12;

let canvasCtx = null;
let referenceWidth = 0;

// True if the system's emoji font draws `ch` as one color glyph. A missing emoji is drawn as a box
// in the fill color (black here), so it has no light pixels; real emoji do, even gray ones like 🪨.
// An unsupported ZWJ sequence splits into several glyphs, so it is too wide.
function canDraw(ch) {
    if (!canvasCtx) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 40;
        canvasCtx = canvas.getContext("2d", { willReadFrequently: true });
        canvasCtx.font = "28px system-ui, sans-serif";
        canvasCtx.textBaseline = "top";
        canvasCtx.fillStyle = "#000";
        referenceWidth = canvasCtx.measureText("😀").width;
    }
    if (canvasCtx.measureText(ch).width > referenceWidth * 1.4) return false;
    canvasCtx.clearRect(0, 0, 40, 40);
    canvasCtx.fillText(ch, 2, 2);
    const px = canvasCtx.getImageData(0, 0, 40, 40).data;
    for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] > 64 && Math.max(px[i], px[i + 1], px[i + 2]) > 60)
            return true;
    }
    return false;
}

let dataPromise = null;
const loadData = () =>
    (dataPromise ??= fetch(new URL("./emoji.json", import.meta.url))
        .then((r) => r.json())
        .then(({ groups }) => ({
            groups: groups.map((g) => ({
                ...g,
                emoji: g.emoji.filter(
                    ([ch, , version]) =>
                        version < CHECK_FROM_VERSION || canDraw(ch),
                ),
            })),
        })));

function cells(list) {
    const box = document.createElement("div");
    box.className = "cells";
    box.append(
        ...list.map(([ch, name]) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "emoji";
            b.textContent = ch;
            b.title = name;
            return b;
        }),
    );
    return box;
}

// Resolves with the chosen emoji, or null if the picker was dismissed.
export async function openEmojiPicker() {
    const [{ groups }, { recentEmoji = [] }] = await Promise.all([
        loadData(),
        browser.storage.local.get("recentEmoji"),
    ]);
    const root = document.getElementById("picker");
    const search = document.getElementById("emoji-search");
    const tabs = document.getElementById("emoji-tabs");
    const grid = document.getElementById("emoji-grid");

    const names = new Map(groups.flatMap((g) => g.emoji));
    const sections = [
        {
            name: "Recent",
            emoji: recentEmoji.map((c) => [c, names.get(c) ?? c]),
        },
        ...groups,
    ].filter((sec) => sec.emoji.length);

    const showSections = () =>
        grid.replaceChildren(
            ...sections.map((sec) => {
                const el = document.createElement("section");
                const h = document.createElement("h3");
                h.textContent = sec.name;
                el.append(h, cells(sec.emoji));
                return el;
            }),
        );

    tabs.replaceChildren(
        ...sections.map((sec, i) => {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = sec.name === "Recent" ? "🕘" : sec.emoji[0][0];
            b.title = sec.name;
            b.dataset.index = String(i);
            return b;
        }),
    );

    return new Promise((resolve) => {
        const stop = new AbortController();
        const on = (el, type, fn) =>
            el.addEventListener(type, fn, { signal: stop.signal });

        const finish = async (picked) => {
            stop.abort();
            root.hidden = true;
            search.value = "";
            if (picked) {
                const recent = [
                    picked,
                    ...recentEmoji.filter((c) => c !== picked),
                ].slice(0, RECENT_MAX);
                await browser.storage.local.set({ recentEmoji: recent });
            }
            resolve(picked);
        };

        on(search, "input", () => {
            const q = search.value.trim();
            if (!q) return showSections();
            const found = searchEmoji(groups, q, 200);
            if (found.length) return grid.replaceChildren(cells(found));
            const p = document.createElement("p");
            p.className = "empty";
            p.textContent = "No emoji found";
            grid.replaceChildren(p);
        });
        on(tabs, "click", (e) => {
            const b = e.target.closest("button");
            if (!b) return;
            if (search.value) {
                search.value = "";
                showSections();
            }
            grid.children[Number(b.dataset.index)]?.scrollIntoView();
        });
        on(grid, "click", (e) => {
            const b = e.target.closest(".emoji");
            if (b) finish(b.textContent);
        });
        on(root, "click", (e) => {
            if (e.target === root) finish(null);
        });
        on(document.getElementById("emoji-close"), "click", () => finish(null));
        on(document, "keydown", (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                finish(null);
            }
        });

        showSections();
        root.hidden = false;
        grid.scrollTop = 0;
        search.focus();
    });
}
