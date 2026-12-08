import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBackup, parseBackup, planRestore } from "../src/lib/backup.js";
import { ImportError } from "../src/lib/importer.js";

const workspaces = [
    { id: "a", name: "Main", icon: "M", color: "#e5484d" },
    {
        id: "b",
        name: "Music",
        icon: "lucide:eighth-notes",
        color: "#46a758",
        iconColor: "#ffffff",
        bgStyle: "outline",
    },
];
const tabs = [
    { url: "https://a.example/", title: "A", pinned: false, ws: "a" },
    { url: "https://b.example/", title: "B", pinned: true, ws: "b" },
];
const settings = { unloadOnLeave: false, workspaceShape: "square" };
const NOW = new Date("2026-12-08T10:00:00Z");

test("buildBackup and parseBackup round-trip", () => {
    const text = JSON.stringify(buildBackup({ workspaces, settings, tabs }, NOW));
    const b = parseBackup(text);
    assert.deepEqual(b.workspaces, workspaces);
    assert.deepEqual(b.tabs, tabs);
    assert.deepEqual(b.settings, settings);
    assert.equal(JSON.parse(text).exportedAt, "2026-12-08T10:00:00.000Z");
});

test("parseBackup rejects other files", () => {
    assert.throws(() => parseBackup("nope"), ImportError);
    assert.throws(() => parseBackup("{}"), ImportError);
    assert.throws(() => parseBackup('[{"windows":{}}]'), ImportError); // a Tab Session Manager export
    assert.throws(
        () => parseBackup(JSON.stringify({ format: "workspaces-strip-backup", version: 99, workspaces: [], tabs: [] })),
        ImportError,
    );
});

test("parseBackup drops broken workspaces and tabs, cleans bad looks", () => {
    const b = parseBackup(
        JSON.stringify({
            format: "workspaces-strip-backup",
            version: 1,
            workspaces: [
                { id: "a", name: "Main", icon: "M", color: "red", bgStyle: "zigzag" },
                { name: "no id" },
                "junk",
            ],
            tabs: [
                { url: "https://a.example/", ws: "a" },
                { url: "https://x.example/", ws: "gone" },
                { url: 42, ws: "a" },
            ],
            settings: "junk",
        }),
    );
    assert.equal(b.workspaces.length, 1);
    assert.equal(b.workspaces[0].color.startsWith("#"), true);
    assert.equal(b.workspaces[0].bgStyle, undefined);
    assert.deepEqual(b.tabs, [{ url: "https://a.example/", title: "", pinned: false, ws: "a" }]);
    assert.deepEqual(b.settings, {});
});

test("planRestore matches by id, then name, appends the rest with their look", () => {
    const current = [
        { id: "a", name: "Renamed", icon: "R", color: "#000000" },
        { id: "zz", name: "Music", icon: "Q", color: "#111111" },
    ];
    const backup = {
        workspaces: [...workspaces, { id: "c", name: "Games", icon: "🎮", color: "#0090ff" }],
        tabs,
    };
    const plan = planRestore(current, backup, new Map(), () => "new-id");
    assert.deepEqual(
        plan.workspaces.map((w) => [w.id, w.name, w.icon]),
        [
            ["a", "Main", "M"],
            ["zz", "Music", "lucide:eighth-notes"],
            ["c", "Games", "🎮"], // keeps its id when free
        ],
    );
    assert.equal(plan.workspaces[1].bgStyle, "outline");
    assert.equal(plan.added, 1);
    assert.deepEqual(
        plan.tabs.map((t) => [t.url, t.ws]),
        [
            ["https://a.example/", "a"],
            ["https://b.example/", "zz"],
        ],
    );
});

test("planRestore skips tabs already open in that workspace and blocked addresses", () => {
    const backup = {
        workspaces,
        tabs: [...tabs, { url: "about:config", title: "", pinned: false, ws: "a" }],
    };
    const open = new Map([["a", new Set(["https://a.example/"])]]);
    const plan = planRestore(workspaces, backup, open, () => "x");
    assert.deepEqual(plan.tabs.map((t) => t.url), ["https://b.example/"]);
    assert.equal(plan.alreadyOpen, 1);
    assert.deepEqual(plan.skipped.map((t) => t.url), ["about:config"]);
});
