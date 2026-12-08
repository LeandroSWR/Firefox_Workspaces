import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    ImportError,
    isOpenable,
    parseTsmExport,
    buildImportPlan,
} from "../src/lib/importer.js";

const sample = readFileSync(
    new URL("./fixtures/tsm-sample.json", import.meta.url),
    "utf8",
);

test("isOpenable allows web pages and about:blank, blocks privileged schemes", () => {
    assert.equal(isOpenable("https://a.example/"), true);
    assert.equal(isOpenable("http://a.example/"), true);
    assert.equal(isOpenable("about:blank"), true);
    for (const u of [
        "about:config",
        "chrome://settings",
        "opera://flags",
        "file:///C:/x",
        "javascript:alert(1)",
        "data:text/html,x",
        "",
        undefined,
    ]) {
        assert.equal(isOpenable(u), false, String(u));
    }
});

test("parseTsmExport rejects non-JSON and wrong shapes", () => {
    assert.throws(() => parseTsmExport("not json"), ImportError);
    assert.throws(() => parseTsmExport("[]"), ImportError);
    assert.throws(() => parseTsmExport('[{"foo":1}]'), ImportError);
});

test("parseTsmExport accepts an array or a single session object", () => {
    assert.equal(parseTsmExport(sample).length, 1);
    const single = JSON.stringify(JSON.parse(sample)[0]);
    assert.equal(parseTsmExport(single).length, 1);
});

test("workspaces are ordered by Opera workspaceId, session-name fallback last", () => {
    const plan = buildImportPlan(parseTsmExport(sample));
    assert.deepEqual(plan.workspaces, [
        "Workspace 1",
        "TikTok",
        "Music",
        "Sample export",
    ]);
});

test("tabs are grouped by workspace, keeping window then index order; windows merge", () => {
    const plan = buildImportPlan(parseTsmExport(sample));
    assert.deepEqual(
        plan.tabs.map((t) => t.title),
        ["A1", "A2", "B1", "T1", "M1", "Plain"],
    );
    assert.deepEqual(plan.tabs[0], {
        url: "https://example.com/a1",
        title: "A1",
        workspaceName: "Workspace 1",
    });
});

test("privileged URLs are skipped and reported", () => {
    const plan = buildImportPlan(parseTsmExport(sample));
    assert.deepEqual(plan.skipped, [
        { url: "about:config", title: "Config", workspaceName: "Music" },
    ]);
});

test("fingerprint is session id and date", () => {
    const plan = buildImportPlan(parseTsmExport(sample));
    assert.deepEqual(plan.fingerprints, ["sess-1|1765171948000"]);
});

test('a session with an empty name falls back to "Imported"', () => {
    const plan = buildImportPlan([
        {
            name: "",
            windows: {
                1: { 1: { index: 0, url: "https://x.example/", title: "X" } },
            },
        },
    ]);
    assert.deepEqual(plan.workspaces, ["Imported"]);
});
