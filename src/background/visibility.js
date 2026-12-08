// Applies the visibility plan for a window in one show call and one hide call.
import { state, tabsInWindow } from "./state.js";
import { planVisibility } from "../lib/visibility.js";

const timers = new Map();

export function scheduleVisibility(windowId) {
    clearTimeout(timers.get(windowId));
    timers.set(
        windowId,
        setTimeout(() => {
            timers.delete(windowId);
            applyVisibility(windowId);
        }, 30),
    );
}

export async function applyVisibility(windowId) {
    const current = state.windowWs.get(windowId);
    if (!current) return;
    const { toShow, toHide } = planVisibility(tabsInWindow(windowId), current);
    if (toShow.length) {
        await browser.tabs.show(toShow).catch(() => {});
        for (const id of toShow) {
            const t = state.tabs.get(id);
            if (t) t.hidden = false;
        }
    }
    if (toHide.length) {
        // tabs.hide resolves with the ids it actually hid; refused tabs (e.g. sharing camera/mic/screen) stay visible.
        const hidden = await browser.tabs.hide(toHide).catch(() => []);
        for (const id of hidden) {
            const t = state.tabs.get(id);
            if (t) t.hidden = true;
        }
    }
}
