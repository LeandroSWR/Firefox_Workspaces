// The strip: renders workspaces for this window and forwards clicks to the background.
import { drawWorkspace, glyph } from "../lib/render-icon.js";
import { isHexColor, isDarkColor } from "../lib/color.js";
import { badgeText } from "../lib/model.js";

const strip = document.getElementById("strip");
const addButton = document.getElementById("add");
const { id: windowId } = await browser.windows.getCurrent();

let contextWsId = null;
let dragId = null;

// The strip's offset inside its browser window, so the editor and search can open docked next to it.
const stripAt = () => ({
    dx: Math.round(window.mozInnerScreenX - window.screenX),
    dy: Math.round(window.mozInnerScreenY - window.screenY),
    w: window.innerWidth,
});

const send = (msg) =>
    browser.runtime.sendMessage({ windowId, strip: stripAt(), ...msg });

async function refresh() {
    const s = await send({ type: "getState" });
    applySidebarColor(s.settings?.sidebarColor);
    document.documentElement.dataset.shape =
        s.settings?.workspaceShape === "square" ? "square" : "circle";
    render(s);
}

// A custom background, with light or dark UI (gear, +, current bar) to match it; none = Firefox theme.
function applySidebarColor(color) {
    const root = document.documentElement.style;
    if (isHexColor(color)) {
        root.backgroundColor = color;
        root.colorScheme = isDarkColor(color) ? "dark" : "light";
    } else {
        root.backgroundColor = "";
        root.colorScheme = "";
    }
}

function render({ workspaces, current, counts, settings }) {
    strip.replaceChildren(
        ...workspaces.map((ws) => {
            const b = document.createElement("button");
            b.className = "ws" + (ws.id === current ? " current" : "");
            drawWorkspace(b, ws);
            const n = counts[ws.id] || 0;
            const showBadge =
                settings?.showTabCount &&
                (!settings.tabCountCurrentOnly || ws.id === current);
            const badge = showBadge ? badgeText(n) : "";
            if (badge) {
                const el = document.createElement("span");
                el.className = "badge";
                el.textContent = badge;
                b.append(el);
            }
            b.title = `${ws.name} — ${n} tab${n === 1 ? "" : "s"}`;
            b.draggable = true;

            b.addEventListener("click", () =>
                send({ type: "switch", id: ws.id }),
            );
            b.addEventListener("contextmenu", () => {
                contextWsId = ws.id;
                browser.menus.overrideContext({ showDefaults: false });
            });
            b.addEventListener("dragstart", (e) => {
                dragId = ws.id;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", ws.id);
            });
            b.addEventListener("dragover", (e) => {
                if (dragId && dragId !== ws.id) {
                    e.preventDefault();
                    b.classList.add("drop-before");
                }
            });
            b.addEventListener("dragleave", () =>
                b.classList.remove("drop-before"),
            );
            b.addEventListener("drop", (e) => {
                e.preventDefault();
                b.classList.remove("drop-before");
                if (dragId && dragId !== ws.id)
                    send({ type: "reorder", id: dragId, beforeId: ws.id });
                dragId = null;
            });
            b.addEventListener("dragend", () => {
                dragId = null;
            });
            return b;
        }),
        addButton,
    ); // + always sits right under the last workspace
}

addButton.addEventListener("click", () =>
    send({ type: "openEditor", mode: "create" }),
);

const settingsButton = document.getElementById("settings");
settingsButton.append(glyph("settings", "currentColor"));
settingsButton.addEventListener("click", () =>
    browser.runtime.openOptionsPage(),
);

const searchButton = document.getElementById("search");
searchButton.append(glyph("search", "currentColor"));
searchButton.addEventListener("click", () => send({ type: "openSearch" }));

browser.menus.onClicked.addListener((info) => {
    if (!contextWsId) return; // the right-click happened in another window's strip
    if (info.menuItemId === "ctx:edit")
        send({ type: "openEditor", mode: "edit", id: contextWsId });
    if (info.menuItemId === "ctx:delete")
        send({ type: "openEditor", mode: "delete", id: contextWsId });
});
// onHidden can fire before onClicked; the timeout keeps contextWsId until the click handler has run.
browser.menus.onHidden.addListener(() => {
    setTimeout(() => {
        contextWsId = null;
    }, 0);
});

browser.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "changed") refresh();
});

refresh();
