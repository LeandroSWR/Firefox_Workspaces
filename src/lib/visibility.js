// Pure decisions about which tabs to show, hide, discard, and which tab succeeds the active one.
import { pickMostRecent } from "./model.js";

export function planVisibility(tabs, currentWs) {
    const toShow = [];
    const toHide = [];
    for (const t of tabs) {
        if (t.pinned) continue; // Firefox cannot hide pinned tabs: they show in every workspace
        const wanted = t.ws === currentWs || t.active;
        if (wanted && t.hidden) toShow.push(t.id);
        else if (!wanted && !t.hidden) toHide.push(t.id);
    }
    return { toShow, toHide };
}

export function discardCandidates(tabs, ws) {
    return tabs
        .filter(
            (t) =>
                t.ws === ws &&
                !t.pinned &&
                !t.active &&
                !t.audible &&
                !t.discarded,
        )
        .map((t) => t.id);
}

export function successorFor(tabs, currentWs, activeId) {
    const best = pickMostRecent(
        tabs.filter(
            (t) => t.ws === currentWs && !t.pinned && t.id !== activeId,
        ),
    );
    return best ? best.id : -1;
}
