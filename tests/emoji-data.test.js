import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEmojiTest, searchEmoji } from "../src/lib/emoji-data.js";

const groups = parseEmojiTest(
    readFileSync(
        new URL("./fixtures/emoji-test-sample.txt", import.meta.url),
        "utf8",
    ),
);

test("keeps groups in order and skips the Component group", () => {
    assert.deepEqual(
        groups.map((g) => g.name),
        ["Smileys & Emotion", "People & Body", "Animals & Nature"],
    );
});

test("keeps fully-qualified emoji only, with their names and emoji versions", () => {
    assert.deepEqual(groups[0].emoji, [
        ["😀", "grinning face", 1],
        ["☺️", "smiling face", 0.6],
    ]);
});

test("drops skin-tone variants", () => {
    assert.deepEqual(groups[1].emoji, [["👋", "waving hand", 0.6]]);
});

test("search matches every word, case-insensitively, with a limit", () => {
    assert.deepEqual(
        searchEmoji(groups, "cat").map((e) => e[0]),
        ["🐱", "🐈"],
    );
    assert.deepEqual(
        searchEmoji(groups, "CAT face").map((e) => e[0]),
        ["🐱"],
    );
    assert.deepEqual(searchEmoji(groups, "   "), []);
    assert.equal(searchEmoji(groups, "a", 1).length, 1);
});
