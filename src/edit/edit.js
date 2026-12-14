// Popup for creating, editing and deleting a workspace.
import {
    PALETTE,
    DEFAULT_ICON_COLOR,
    defaultIcon,
    iconColorOf,
    isOutline,
} from "../lib/model.js";
import {
    PRESET_ICONS,
    CUSTOM_TILE_ICON,
    isPresetIcon,
    presetName,
    presetIcon,
    menuLabel,
} from "../lib/icons.js";
import { drawWorkspace, glyph } from "../lib/render-icon.js";
import { openEmojiPicker } from "./emoji-picker.js";
import { closeWhenUnfocused } from "../lib/auto-close.js";

closeWhenUnfocused(); // clicking outside the editor cancels it

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mode = params.get("mode"); // 'create' | 'edit' | 'delete'
const id = params.get("id");
const windowId = Number(params.get("windowId"));

const s = await browser.runtime.sendMessage({ type: "getState", windowId });
const ws = s.workspaces.find((w) => w.id === id);
document.documentElement.dataset.shape =
    s.settings?.workspaceShape === "square" ? "square" : "circle";

for (const b of document.querySelectorAll(".cancel"))
    b.addEventListener("click", () => window.close());

if (mode === "delete" && ws) showDelete();
else showEdit();

function tile(onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tile";
    b.addEventListener("click", onClick);
    return b;
}

// A row of color swatches plus a custom color input. get/set read and write the chosen color.
function swatchRow(container, colors, get, set) {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase();
    const buttons = colors.map((c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch" + (c === "transparent" ? " transparent" : "");
        b.title = c === "transparent" ? "No background" : c;
        if (c !== "transparent") b.style.background = c;
        b.dataset.color = c;
        b.addEventListener("click", () => set(c));
        return b;
    });
    const custom = document.createElement("input");
    custom.type = "color";
    custom.title = "Custom color";
    custom.addEventListener("input", () => set(custom.value));
    container.append(...buttons, custom);
    return {
        paint() {
            const v = get();
            for (const b of buttons)
                b.classList.toggle("selected", same(b.dataset.color, v));
            if (v !== "transparent") custom.value = v;
            custom.classList.toggle(
                "selected",
                !colors.some((c) => same(c, v)),
            );
        },
    };
}

function showEdit() {
    const form = $("edit");
    const name = $("name");
    const preview = $("preview");
    form.hidden = false;
    $("edit-title").textContent = ws ? "Edit workspace" : "New workspace";
    name.value = ws?.name ?? "";

    // Icon choice: 'letter' (first letter of the name), 'preset', or 'custom' (emoji/text).
    let kind = "letter";
    let preset = null;
    let custom = null;
    if (ws && isPresetIcon(ws.icon)) {
        kind = "preset";
        preset = presetName(ws.icon);
    } else if (ws && ws.icon !== defaultIcon(ws.name)) {
        kind = "custom";
        custom = ws.icon;
    }
    let circle = ws?.color ?? PALETTE[s.workspaces.length % PALETTE.length];
    let iconColor = ws ? iconColorOf(ws) : DEFAULT_ICON_COLOR;
    let bgStyle = isOutline(ws) ? "outline" : "fill";
    const keepLoaded = $("keep-loaded");
    keepLoaded.checked = !!ws?.keepLoaded;
    const styleButtons = [...document.querySelectorAll("#bg-style button")];
    for (const b of styleButtons)
        b.addEventListener("click", () => {
            bgStyle = b.dataset.style;
            update();
        });

    const currentIcon = () =>
        kind === "preset"
            ? presetIcon(preset)
            : kind === "custom"
              ? custom
              : defaultIcon(name.value);

    const letterTile = tile(() => {
        kind = "letter";
        update();
    });
    letterTile.textContent = "Aa";
    letterTile.title = "First letter of the name";
    const presetTiles = PRESET_ICONS.map((n) => {
        const t = tile(() => {
            kind = "preset";
            preset = n;
            update();
        });
        t.title = n;
        t.dataset.preset = n;
        t.append(glyph(n, "currentColor"));
        return t;
    });
    const customTile = tile(async () => {
        const picked = await openEmojiPicker();
        if (picked) {
            kind = "custom";
            custom = picked;
        }
        update();
    });
    customTile.title = "Choose an emoji";
    $("icons").append(letterTile, ...presetTiles, customTile);

    const circleRow = swatchRow(
        $("circle-colors"),
        ["transparent", ...PALETTE],
        () => circle,
        (c) => {
            circle = c;
            update();
        },
    );
    const iconRow = swatchRow(
        $("icon-colors"),
        [DEFAULT_ICON_COLOR, ...PALETTE],
        () => iconColor,
        (c) => {
            iconColor = c;
            update();
        },
    );

    function update() {
        letterTile.classList.toggle("selected", kind === "letter");
        for (const t of presetTiles)
            t.classList.toggle(
                "selected",
                kind === "preset" && t.dataset.preset === preset,
            );
        customTile.classList.toggle("selected", kind === "custom");
        customTile.classList.toggle("emoji-tile", !!custom);
        if (custom) customTile.textContent = custom;
        else
            customTile.replaceChildren(glyph(CUSTOM_TILE_ICON, "currentColor"));
        for (const b of styleButtons) {
            const on = b.dataset.style === bgStyle;
            b.classList.toggle("selected", on);
            b.setAttribute("aria-checked", String(on));
        }
        circleRow.paint();
        iconRow.paint();
        drawWorkspace(preview, {
            icon: currentIcon(),
            color: circle,
            iconColor,
            bgStyle,
        });
    }

    name.addEventListener("input", update);
    update();
    name.focus();

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const payload = {
            name: name.value,
            icon: currentIcon(),
            color: circle,
            iconColor,
            bgStyle,
            keepLoaded: keepLoaded.checked,
        };
        if (ws)
            await browser.runtime.sendMessage({
                type: "update",
                id: ws.id,
                ...payload,
            });
        else
            await browser.runtime.sendMessage({
                type: "create",
                windowId,
                ...payload,
            });
        window.close();
    });
}

function showDelete() {
    const form = $("remove");
    const question = $("question");
    const choices = $("choices");
    const target = $("target");
    const confirmButton = $("confirm-delete");
    form.hidden = false;

    const count = s.counts[ws.id] || 0;
    if (s.workspaces.length <= 1) {
        question.textContent = "You can’t delete your only workspace.";
        choices.hidden = true;
        confirmButton.disabled = true;
        return;
    }
    question.textContent = `Delete “${ws.name}”? It has ${count} tab${count === 1 ? "" : "s"}.`;
    choices.hidden = count === 0;
    for (const w of s.workspaces) {
        if (w.id === ws.id) continue;
        target.append(new Option(menuLabel(w), w.id));
    }

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const chosen = form.querySelector("input[name=mode]:checked").value;
        await browser.runtime.sendMessage({
            type: "delete",
            id: ws.id,
            mode: chosen,
            targetId: target.value,
        });
        window.close();
    });
}
