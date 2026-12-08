import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
    PRESET_ICONS,
    CUSTOM_TILE_ICON,
    isPresetIcon,
    presetName,
    presetIcon,
    menuLabel,
} from "../src/lib/icons.js";

test("there are 28 unique presets, not including the custom tile icon", () => {
    assert.equal(PRESET_ICONS.length, 28);
    assert.equal(new Set(PRESET_ICONS).size, 28);
    assert.ok(!PRESET_ICONS.includes(CUSTOM_TILE_ICON));
});

test("preset icon helpers", () => {
    assert.equal(presetIcon("star"), "lucide:star");
    assert.equal(presetName("lucide:star"), "star");
    assert.equal(presetName("S"), null);
    assert.equal(isPresetIcon("lucide:star"), true);
    assert.equal(isPresetIcon("lucide:nope"), false);
    assert.equal(isPresetIcon("🎵"), false);
    assert.equal(isPresetIcon(undefined), false);
});

test("menuLabel shows letters and emoji but not preset ids", () => {
    assert.equal(menuLabel({ name: "Music", icon: "🎵" }), "🎵  Music");
    assert.equal(
        menuLabel({ name: "Music", icon: "lucide:eighth-notes" }),
        "Music",
    );
});

test("every preset and the custom tile icon has its SVG bundled", () => {
    for (const n of [...PRESET_ICONS, CUSTOM_TILE_ICON]) {
        assert.ok(
            existsSync(
                new URL(`../src/icons/presets/${n}.svg`, import.meta.url),
            ),
            n,
        );
    }
});
