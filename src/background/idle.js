// Unload when idle: once a minute, unload tabs idle for the chosen time. By default only in
// workspaces no window shows, timed from when you left them (see lib/unload.js).
import { state } from "./state.js";
import { idleCandidates } from "../lib/unload.js";

// What "keep loaded" currently protects; also used by unload on leave.
export function keepRules() {
    return {
        sites: state.settings.keepSites || [],
        keepAudible: state.settings.keepAudible !== false,
        keptWs: new Set(
            state.workspaces.filter((w) => w.keepLoaded).map((w) => w.id),
        ),
    };
}

export async function unloadIdle(now = Date.now()) {
    const ids = idleCandidates([...state.tabs.values()], now, {
        minutes: state.settings.idleUnloadMinutes,
        pinned: state.settings.idleUnloadPinned,
        everywhere: state.settings.idleUnloadEverywhere,
        openWs: new Set(state.windowWs.values()), // shown in some window = current
        leftAt: state.wsLeftAt,
        ...keepRules(),
    });
    if (ids.length) await browser.tabs.discard(ids).catch(() => {});
}

export function startIdleTimer() {
    setInterval(
        () =>
            unloadIdle().catch((err) =>
                console.error("[workspaces-strip]", err),
            ),
        60000,
    );
}
