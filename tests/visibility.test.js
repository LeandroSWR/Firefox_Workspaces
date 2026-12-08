import { test } from "node:test";
import assert from "node:assert/strict";
import {
    planVisibility,
    discardCandidates,
    successorFor,
} from "../src/lib/visibility.js";

const tab = (id, ws, extra = {}) => ({
    id,
    windowId: 1,
    ws,
    hidden: false,
    pinned: false,
    audible: false,
    discarded: false,
    active: false,
    lastAccessed: id,
    ...extra,
});

test("hides visible tabs of other workspaces and shows hidden tabs of the current one", () => {
    const tabs = [
        tab(1, "a"),
        tab(2, "b"),
        tab(3, "a", { hidden: true }),
        tab(4, "b", { hidden: true }),
    ];
    assert.deepEqual(planVisibility(tabs, "a"), { toShow: [3], toHide: [2] });
});

test("never hides the active tab or pinned tabs", () => {
    const tabs = [
        tab(1, "b", { active: true }),
        tab(2, "b", { pinned: true }),
        tab(3, "b"),
    ];
    assert.deepEqual(planVisibility(tabs, "a"), { toShow: [], toHide: [3] });
});

test("shows a hidden active tab even from another workspace", () => {
    const tabs = [tab(1, "b", { active: true, hidden: true })];
    assert.deepEqual(planVisibility(tabs, "a"), { toShow: [1], toHide: [] });
});

test("sends nothing when already correct", () => {
    const tabs = [tab(1, "a"), tab(2, "b", { hidden: true })];
    assert.deepEqual(planVisibility(tabs, "a"), { toShow: [], toHide: [] });
});

test("discardCandidates skips pinned, active, audible and already discarded tabs", () => {
    const tabs = [
        tab(1, "a"),
        tab(2, "a", { pinned: true }),
        tab(3, "a", { active: true }),
        tab(4, "a", { audible: true }),
        tab(5, "a", { discarded: true }),
        tab(6, "b"),
    ];
    assert.deepEqual(discardCandidates(tabs, "a"), [1]);
});

test("successorFor picks the most recent other tab of the current workspace", () => {
    const tabs = [
        tab(1, "a", { active: true, lastAccessed: 50 }),
        tab(2, "a", { lastAccessed: 10 }),
        tab(3, "a", { lastAccessed: 30 }),
        tab(4, "b", { lastAccessed: 99 }),
        tab(5, "a", { pinned: true, lastAccessed: 98 }),
    ];
    assert.equal(successorFor(tabs, "a", 1), 3);
});

test("successorFor returns -1 when the workspace has no other tab", () => {
    assert.equal(
        successorFor([tab(1, "a", { active: true }), tab(2, "b")], "a", 1),
        -1,
    );
});
