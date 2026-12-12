// Search window (strip button or Alt+Shift+F): a search over every tab in every workspace;
// the workspace tiles narrow it to one workspace. It acts like a popup: Esc, a choice or clicking away closes it.
import { drawWorkspace } from "../lib/render-icon.js";
import { searchTabs, domainOf } from "../lib/search.js";
import { closeWhenUnfocused } from "../lib/auto-close.js";

const tilesEl = document.getElementById("tiles");
const query = document.getElementById("query");
const list = document.getElementById("results");
const empty = document.getElementById("empty");
// The browser window this search was opened from; this page is its own popup window.
const windowId = Number(new URLSearchParams(location.search).get("windowId"));

addEventListener("keydown", (e) => {
    if (e.key === "Escape") window.close();
});
closeWhenUnfocused();

const send = (msg) => browser.runtime.sendMessage({ windowId, ...msg });

const [state, tabs] = await Promise.all([
    send({ type: "getState" }),
    send({ type: "listTabs" }),
]);
const byId = new Map(state.workspaces.map((ws) => [ws.id, ws]));
document.documentElement.dataset.shape =
    state.settings?.workspaceShape === "square" ? "square" : "circle";

let rows = [];
let selected = 0;
let filterWs = null; // workspace id the results are limited to, or null for all

function renderTiles() {
    tilesEl.replaceChildren(
        ...state.workspaces.map((ws) => {
            const b = document.createElement("button");
            b.className = "tile";
            b.dataset.id = ws.id;
            drawWorkspace(b, ws);
            b.title = `Only tabs in ${ws.name}`;
            b.setAttribute("aria-pressed", "false");
            b.addEventListener("click", () => {
                filterWs = filterWs === ws.id ? null : ws.id; // click again for all
                selected = 0;
                updateFilter();
                renderResults();
                query.focus();
            });
            return b;
        }),
    );
}

// Remote and data: icons load fine in an extension page; chrome:// and the like do not.
function favicon(url) {
    if (/^(https?|data):/.test(url || "")) {
        const img = document.createElement("img");
        img.className = "favicon";
        img.src = url;
        img.alt = "";
        img.addEventListener("error", () => img.replaceWith(blankIcon()));
        return img;
    }
    return blankIcon();
}
const blankIcon = () => {
    const el = document.createElement("span");
    el.className = "favicon";
    return el;
};

function wsMark(t) {
    const el = document.createElement("span");
    if (t.pinned) {
        el.className = "pin";
        el.textContent = "📌";
        el.title = "Pinned (every workspace)";
        return el;
    }
    const ws = byId.get(t.ws);
    if (!ws) return el;
    el.className = "ws-mark";
    drawWorkspace(el, ws);
    el.title = ws.name;
    return el;
}

function updateFilter() {
    tilesEl.classList.toggle("filtering", filterWs !== null);
    for (const b of tilesEl.children)
        b.setAttribute("aria-pressed", String(b.dataset.id === filterWs));
    const ws = byId.get(filterWs);
    query.placeholder = ws
        ? `Search tabs in ${ws.name}`
        : "Search tabs in every workspace";
}

function renderResults() {
    const pool = filterWs
        ? tabs.filter((t) => !t.pinned && t.ws === filterWs)
        : tabs;
    rows = searchTabs(pool, query.value);
    selected = Math.min(selected, Math.max(rows.length - 1, 0));
    empty.hidden = rows.length > 0;
    list.replaceChildren(
        ...rows.map((t, i) => {
            const li = document.createElement("li");
            li.className = "row";
            li.role = "option";
            li.setAttribute("aria-selected", String(i === selected));
            const label = document.createElement("span");
            label.className = "label";
            const title = document.createElement("span");
            title.className = "title";
            title.textContent = t.title || t.url || "Untitled";
            const domain = document.createElement("span");
            domain.className = "domain";
            domain.textContent = domainOf(t.url);
            label.append(title, domain);
            li.title = `${t.title || ""}\n${t.url || ""}`.trim();
            li.append(favicon(t.favIconUrl), label, wsMark(t));
            li.addEventListener("click", () => open(t));
            li.addEventListener("mousemove", () => select(i));
            return li;
        }),
    );
}

function select(i) {
    if (i === selected || !rows.length) return;
    list.children[selected]?.setAttribute("aria-selected", "false");
    selected = (i + rows.length) % rows.length;
    const li = list.children[selected];
    li.setAttribute("aria-selected", "true");
    li.scrollIntoView({ block: "nearest" });
}

async function open(t) {
    await send({ type: "focusTab", tabId: t.id });
    window.close();
}

query.addEventListener("input", () => {
    selected = 0;
    renderResults();
});
query.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") select(selected + 1);
    else if (e.key === "ArrowUp") select(selected - 1);
    else if (e.key === "Enter" && rows[selected]) open(rows[selected]);
    else return;
    e.preventDefault();
});

renderTiles();
renderResults();
query.focus();
