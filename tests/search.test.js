import { test } from "node:test";
import assert from "node:assert/strict";
import { searchTabs, domainOf } from "../src/lib/search.js";

const tab = (id, title, url, lastAccessed = 0, extra = {}) => ({
    id,
    title,
    url,
    lastAccessed,
    ...extra,
});

const tabs = [
    tab(1, "Workspaces Strip", "https://github.com/someone/ws", 10),
    tab(2, "Inbox", "https://mail.example.com/", 50),
    tab(3, "GitHub", "https://github.com/", 30),
    tab(4, "Recipes for work lunches", "https://food.example/", 40),
];

const ids = (rows) => rows.map((t) => t.id);

test("every word must appear in the title or the address", () => {
    assert.deepEqual(ids(searchTabs(tabs, "git work")), [1]);
    assert.deepEqual(ids(searchTabs(tabs, "MAIL")), [2]);
    assert.deepEqual(ids(searchTabs(tabs, "nothing-matches")), []);
});

test("title matches come first, then most recently used", () => {
    // "work": 4 (title, 40) and 1 (title, 10); "github": 3 by title, 1 only by address.
    assert.deepEqual(ids(searchTabs(tabs, "work")), [4, 1]);
    assert.deepEqual(ids(searchTabs(tabs, "github")), [3, 1]);
});

test("an empty query lists every tab, most recent first", () => {
    assert.deepEqual(ids(searchTabs(tabs, "")), [2, 4, 3, 1]);
    assert.deepEqual(ids(searchTabs(tabs, "   ")), [2, 4, 3, 1]);
});

test("results are capped", () => {
    const many = Array.from({ length: 80 }, (_, i) =>
        tab(i, `Tab ${i}`, "https://x.example/", i),
    );
    assert.equal(searchTabs(many, "tab").length, 50);
    assert.equal(searchTabs(many, "", 5).length, 5);
});

test("missing titles and addresses don't break matching", () => {
    const odd = [tab(1, undefined, undefined, 1), tab(2, "Odd", "", 2)];
    assert.deepEqual(ids(searchTabs(odd, "odd")), [2]);
});

test("domainOf gives the host without www", () => {
    assert.equal(domainOf("https://www.example.com/a?b"), "example.com");
    assert.equal(domainOf("https://mail.example.com/"), "mail.example.com");
    assert.equal(domainOf("about:newtab"), "about:newtab");
    assert.equal(domainOf("not a url"), "");
});
