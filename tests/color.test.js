import { test } from "node:test";
import assert from "node:assert/strict";
import { isHexColor, isDarkColor } from "../src/lib/color.js";

test("isHexColor accepts #rrggbb only", () => {
    assert.equal(isHexColor("#1a2B3c"), true);
    for (const c of ["#fff", "red", "", null, undefined, "#12345g"])
        assert.equal(isHexColor(c), false, String(c));
});

test("isDarkColor tells which colors need light text", () => {
    assert.equal(isDarkColor("#000000"), true);
    assert.equal(isDarkColor("#1c1b22"), true);
    assert.equal(isDarkColor("#e5484d"), true);
    assert.equal(isDarkColor("#ffffff"), false);
    assert.equal(isDarkColor("#ffc53d"), false);
    assert.equal(isDarkColor("#f0f0f4"), false);
});
