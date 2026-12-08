import { test } from "node:test";
import assert from "node:assert/strict";
import {
    PALETTE,
    makeId,
    defaultIcon,
    createWorkspace,
    updateWorkspace,
    moveWorkspaceBefore,
    deleteWorkspace,
    neighbourOf,
    stepWorkspace,
    pickMostRecent,
    isKnown,
    iconColorOf,
    badgeText,
} from "../src/lib/model.js";

const three = () => [
    { id: "a", name: "A", icon: "A", color: PALETTE[0] },
    { id: "b", name: "B", icon: "B", color: PALETTE[1] },
    { id: "c", name: "C", icon: "C", color: PALETTE[2] },
];

test("makeId returns distinct ws- ids", () => {
    const a = makeId();
    const b = makeId();
    assert.match(a, /^ws-/);
    assert.notEqual(a, b);
});

test("defaultIcon takes the first character, upper-cased", () => {
    assert.equal(defaultIcon("music"), "M");
    assert.equal(defaultIcon("  plex"), "P");
    assert.equal(defaultIcon(""), "?");
    assert.equal(defaultIcon("🎵 Music"), "🎵");
});

test("createWorkspace appends with palette color by position and default icon", () => {
    const list = createWorkspace([], "Study", "x1");
    assert.deepEqual(list, [
        { id: "x1", name: "Study", icon: "S", color: PALETTE[0] },
    ]);
    const two = createWorkspace(list, "  ", "x2");
    assert.equal(two[1].name, "Workspace");
    assert.equal(two[1].color, PALETTE[1]);
});

test("createWorkspace does not mutate the input", () => {
    const list = three();
    createWorkspace(list, "D", "d");
    assert.equal(list.length, 3);
});

test("updateWorkspace changes valid fields and ignores invalid ones", () => {
    let list = updateWorkspace(three(), "b", {
        name: " Bee ",
        icon: "🐝",
        color: "#123abc",
    });
    assert.deepEqual(list[1], {
        id: "b",
        name: "Bee",
        icon: "🐝",
        color: "#123abc",
    });
    list = updateWorkspace(list, "b", { name: "  ", icon: "", color: "red" });
    assert.deepEqual(list[1], {
        id: "b",
        name: "Bee",
        icon: "🐝",
        color: "#123abc",
    });
});

test("moveWorkspaceBefore places the item before the target, or at the end", () => {
    const ids = (l) => l.map((w) => w.id).join("");
    assert.equal(ids(moveWorkspaceBefore(three(), "c", "a")), "cab");
    assert.equal(ids(moveWorkspaceBefore(three(), "a", "c")), "bac");
    assert.equal(ids(moveWorkspaceBefore(three(), "a", null)), "bca");
    assert.equal(ids(moveWorkspaceBefore(three(), "zz", "a")), "abc");
});

test("deleteWorkspace removes, but never the last one", () => {
    assert.deepEqual(
        deleteWorkspace(three(), "b").map((w) => w.id),
        ["a", "c"],
    );
    assert.throws(() => deleteWorkspace([three()[0]], "a"), /last workspace/);
});

test("neighbourOf prefers the next workspace, else the previous", () => {
    assert.equal(neighbourOf(three(), "a"), "b");
    assert.equal(neighbourOf(three(), "c"), "b");
    assert.equal(neighbourOf([three()[0]], "a"), null);
    assert.equal(neighbourOf(three(), "zz"), null);
});

test("stepWorkspace wraps in both directions", () => {
    assert.equal(stepWorkspace(three(), "c", 1), "a");
    assert.equal(stepWorkspace(three(), "a", -1), "c");
    assert.equal(stepWorkspace(three(), "b", 1), "c");
    assert.equal(stepWorkspace([], "a", 1), null);
});

test("pickMostRecent returns the tab with the highest lastAccessed", () => {
    assert.equal(pickMostRecent([]), null);
    const tabs = [
        { id: 1, lastAccessed: 5 },
        { id: 2, lastAccessed: 9 },
        { id: 3 },
    ];
    assert.equal(pickMostRecent(tabs).id, 2);
});

test("isKnown", () => {
    assert.equal(isKnown(three(), "b"), true);
    assert.equal(isKnown(three(), undefined), false);
});

test("updateWorkspace accepts a transparent circle and a separate icon color", () => {
    const list = updateWorkspace(three(), "a", {
        color: "transparent",
        iconColor: "#46a758",
    });
    assert.equal(list[0].color, "transparent");
    assert.equal(list[0].iconColor, "#46a758");
    const bad = updateWorkspace(list, "a", {
        color: "red",
        iconColor: "transparent",
    });
    assert.equal(bad[0].color, "transparent");
    assert.equal(bad[0].iconColor, "#46a758");
});

test("updateWorkspace accepts known preset icons only", () => {
    assert.equal(
        updateWorkspace(three(), "a", { icon: "lucide:star" })[0].icon,
        "lucide:star",
    );
    assert.equal(
        updateWorkspace(three(), "a", { icon: "lucide:nope" })[0].icon,
        "A",
    );
});

test("updateWorkspace allows emoji sequences up to 16 code points", () => {
    assert.equal(
        updateWorkspace(three(), "a", { icon: "x".repeat(17) })[0].icon,
        "A",
    );
    assert.equal(updateWorkspace(three(), "a", { icon: "👩‍❤️‍💋‍👨" })[0].icon, "👩‍❤️‍💋‍👨");
});

test("iconColorOf defaults to white for older workspaces", () => {
    assert.equal(iconColorOf(three()[0]), "#ffffff");
    assert.equal(iconColorOf({ iconColor: "#123abc" }), "#123abc");
});

test("badgeText shows the tab count, nothing for empty, caps at 999+", () => {
    assert.equal(badgeText(0), "");
    assert.equal(badgeText(undefined), "");
    assert.equal(badgeText(7), "7");
    assert.equal(badgeText(217), "217");
    assert.equal(badgeText(999), "999");
    assert.equal(badgeText(1000), "999+");
});

test("updateWorkspace stores fill or outline background style only", () => {
    const list = updateWorkspace(three(), "a", { bgStyle: "outline" });
    assert.equal(list[0].bgStyle, "outline");
    assert.equal(updateWorkspace(list, "a", { bgStyle: "dotted" })[0].bgStyle, "outline");
    assert.equal(updateWorkspace(list, "a", { bgStyle: "fill" })[0].bgStyle, "fill");
    assert.equal(updateWorkspace(three(), "a", {})[0].bgStyle, undefined);
});
