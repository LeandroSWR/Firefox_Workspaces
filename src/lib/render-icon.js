// Draws a workspace's circle and icon into an element. Shared by the strip and the editor.
import { isPresetIcon, presetName } from "./icons.js";
import { iconColorOf, isOutline } from "./model.js";

const presetUrl = (name) =>
    new URL(`../icons/presets/${name}.svg`, import.meta.url).href;

// A preset icon as a CSS mask, so it can take any color.
export function glyph(name, color) {
    const el = document.createElement("span");
    el.className = "glyph";
    el.style.maskImage = `url("${presetUrl(name)}")`;
    el.style.backgroundColor = color;
    return el;
}

export function drawWorkspace(el, ws) {
    // Outline: a ring in the background color with nothing filled in; the border sits inside the box.
    const outline = isOutline(ws) && ws.color !== "transparent";
    el.style.boxSizing = "border-box";
    el.style.backgroundColor = outline ? "transparent" : ws.color;
    el.style.border = outline ? `2px solid ${ws.color}` : "";
    const color = iconColorOf(ws);
    if (isPresetIcon(ws.icon)) {
        el.replaceChildren(glyph(presetName(ws.icon), color));
        return;
    }
    const text = document.createElement("span");
    text.className = "text";
    text.textContent = ws.icon;
    text.style.color = color;
    el.replaceChildren(text);
}
