import { test } from "node:test";
import assert from "node:assert/strict";
import {
    parseSites,
    siteMatches,
    isKept,
    idleCandidates,
} from "../src/lib/unload.js";
import { discardCandidates } from "../src/lib/visibility.js";
import { createWorkspace, updateWorkspace } from "../src/lib/model.js";

const MIN = 60000;
const NOW = 1_000 * MIN;

const tab = (id, extra = {}) => ({
    id,
    ws: "a",
    url: `https://site${id}.example/`,
    lastAccessed: NOW - 60 * MIN,
    ...extra,
});

test("parseSites accepts hosts, addresses and junk, one per line", () => {
    assert.deepEqual(
        parseSites(
            "Mail.Example.com\nhttps://www.youtube.com/watch?v=1\n\n  chat.example.org/  \nnot a site!\nmail.example.com",
        ),
        ["mail.example.com", "youtube.com", "chat.example.org"],
    );
    assert.deepEqual(parseSites(["a.example", "", 5]), ["a.example"]);
    assert.deepEqual(parseSites(undefined), []);
});

test("a site covers its subdomains, not look-alikes", () => {
    const sites = ["example.com"];
    assert.equal(siteMatches("https://example.com/x", sites), true);
    assert.equal(siteMatches("https://mail.example.com/", sites), true);
    assert.equal(siteMatches("https://www.example.com/", sites), true);
    assert.equal(siteMatches("https://notexample.com/", sites), false);
    assert.equal(siteMatches("about:blank", sites), false);
    assert.equal(siteMatches(undefined, sites), false);
});

test("kept by tab, by site or by workspace", () => {
    const keep = { sites: ["mail.example.com"], keptWs: new Set(["k"]) };
    assert.equal(isKept(tab(1, { keep: true }), keep), true);
    assert.equal(isKept(tab(2, { url: "https://mail.example.com/" }), keep), true);
    assert.equal(isKept(tab(3, { ws: "k" }), keep), true);
    assert.equal(isKept(tab(4), keep), false);
    assert.equal(isKept(tab(5), {}), false);
});

test("idle tabs past the limit unload; recent ones don't", () => {
    const tabs = [
        tab(1, { lastAccessed: NOW - 31 * MIN }),
        tab(2, { lastAccessed: NOW - 29 * MIN }),
        tab(3, { lastAccessed: NOW - 30 * MIN }),
    ];
    assert.deepEqual(idleCandidates(tabs, NOW, { minutes: 30 }), [1, 3]);
});

test("off at 0 minutes", () => {
    assert.deepEqual(idleCandidates([tab(1)], NOW, { minutes: 0 }), []);
    assert.deepEqual(idleCandidates([tab(1)], NOW, {}), []);
});

test("active, audible, already unloaded and kept tabs stay", () => {
    const tabs = [
        tab(1, { active: true }),
        tab(2, { audible: true }),
        tab(3, { discarded: true }),
        tab(4, { keep: true }),
        tab(5, { ws: "k" }),
        tab(6, { url: "https://mail.example.com/inbox" }),
        tab(7),
    ];
    const opts = {
        minutes: 10,
        sites: ["mail.example.com"],
        keptWs: new Set(["k"]),
    };
    assert.deepEqual(idleCandidates(tabs, NOW, opts), [7]);
});

test("pinned tabs only unload when that option is on", () => {
    const tabs = [tab(1, { pinned: true }), tab(2)];
    assert.deepEqual(idleCandidates(tabs, NOW, { minutes: 10 }), [2]);
    assert.deepEqual(
        idleCandidates(tabs, NOW, { minutes: 10, pinned: true }),
        [1, 2],
    );
});

test("the current workspace is left alone unless 'everywhere' is on", () => {
    const tabs = [tab(1, { ws: "cur" }), tab(2, { ws: "other" })];
    const openWs = new Set(["cur"]);
    assert.deepEqual(idleCandidates(tabs, NOW, { minutes: 10, openWs }), [2]);
    assert.deepEqual(
        idleCandidates(tabs, NOW, { minutes: 10, openWs, everywhere: true }),
        [1, 2],
    );
});

test("in other workspaces the clock starts when you left the workspace", () => {
    // Viewed an hour ago, but its workspace was only left 5 minutes ago: not yet.
    const tabs = [tab(1, { ws: "b", lastAccessed: NOW - 60 * MIN })];
    const leftAt = new Map([["b", NOW - 5 * MIN]]);
    assert.deepEqual(idleCandidates(tabs, NOW, { minutes: 10, leftAt }), []);
    leftAt.set("b", NOW - 10 * MIN);
    assert.deepEqual(idleCandidates(tabs, NOW, { minutes: 10, leftAt }), [1]);
});

test("pinned tabs, shown in every workspace, go by their last view alone", () => {
    const tabs = [tab(1, { ws: "cur", pinned: true })];
    const opts = { minutes: 10, pinned: true, openWs: new Set(["cur"]) };
    assert.deepEqual(idleCandidates(tabs, NOW, opts), [1]);
});

test("tabs playing audio are kept unless that option is turned off", () => {
    const tabs = [tab(1, { audible: true }), tab(2)];
    assert.deepEqual(idleCandidates(tabs, NOW, { minutes: 10 }), [2]);
    assert.deepEqual(
        idleCandidates(tabs, NOW, { minutes: 10, keepAudible: false }),
        [1, 2],
    );
    assert.deepEqual(discardCandidates(tabs, "a", {}), [2]);
    assert.deepEqual(discardCandidates(tabs, "a", { keepAudible: false }), [1, 2]);
});

test("tabs with no known last view are left alone", () => {
    assert.deepEqual(
        idleCandidates([tab(1, { lastAccessed: 0 })], NOW, { minutes: 10 }),
        [],
    );
});

test("unload on leave also respects keep loaded", () => {
    const tabs = [tab(1), tab(2, { keep: true }), tab(3, { ws: "k" })];
    assert.deepEqual(discardCandidates(tabs, "a"), [1]); // the tab's own mark always counts
    assert.deepEqual(
        discardCandidates(tabs, "k", { keptWs: new Set(["k"]) }),
        [],
    );
});

test("workspaces store keepLoaded only when on", () => {
    let list = createWorkspace([], "Main", "a");
    list = updateWorkspace(list, "a", { keepLoaded: true });
    assert.equal(list[0].keepLoaded, true);
    list = updateWorkspace(list, "a", { name: "Main 2" });
    assert.equal(list[0].keepLoaded, true, "untouched when not given");
    list = updateWorkspace(list, "a", { keepLoaded: false });
    assert.equal("keepLoaded" in list[0], false);
});
