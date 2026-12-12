import { test } from "node:test";
import assert from "node:assert/strict";
import { dockPlacement } from "../src/lib/dock.js";

const parent = { left: 100, top: 50, width: 1200, height: 800 };
const size = { width: 400, height: 540 };

test("opens right next to a strip on the left, level with its top", () => {
    const strip = { dx: 0, dy: 90, w: 48 };
    assert.deepEqual(dockPlacement(parent, strip, size), {
        left: 100 + 48 + 2,
        top: 50 + 90,
    });
});

test("opens to the left of a strip on the right side", () => {
    const strip = { dx: 1152, dy: 90, w: 48 };
    assert.deepEqual(dockPlacement(parent, strip, size), {
        left: 100 + 1152 - 400 - 2,
        top: 140,
    });
});

test("moves up so it never hangs below the browser window", () => {
    const strip = { dx: 0, dy: 400, w: 48 };
    const { top } = dockPlacement(parent, strip, size);
    assert.equal(top, 50 + 800 - 540);
});

test("stays inside the window's top when the window is short", () => {
    const short = { ...parent, height: 300 };
    const { top } = dockPlacement(short, { dx: 0, dy: 90, w: 48 }, size);
    assert.equal(top, 50);
});

test("without a strip position, assumes a slim strip on the left", () => {
    const { left, top } = dockPlacement(parent, null, size);
    assert.equal(left, 100 + 48 + 2);
    assert.ok(top > 50 && top < 200);
});
