import { test } from "node:test";
import assert from "node:assert/strict";
import { closeWhenUnfocused } from "../src/lib/auto-close.js";

class FakeInput extends EventTarget {
    constructor(type) {
        super();
        this.type = type;
    }
}

function fakeWindow({ focused = true } = {}) {
    const win = new EventTarget();
    const doc = new EventTarget();
    doc.focused = focused;
    doc.hasFocus = () => doc.focused;
    win.document = doc;
    win.HTMLInputElement = FakeInput;
    win.closed = false;
    win.close = () => {
        win.closed = true;
    };
    win.blurNow = () => {
        doc.focused = false;
        win.dispatchEvent(new Event("blur"));
    };
    win.focusNow = () => {
        doc.focused = true;
        win.dispatchEvent(new Event("focus"));
    };
    win.clickOn = (target) => {
        const e = new Event("click");
        Object.defineProperty(e, "target", { value: target });
        doc.dispatchEvent(e);
    };
    return win;
}

const settle = () => new Promise((r) => setTimeout(r, 150));

test("closes when focus moves to another window", async () => {
    const win = fakeWindow();
    closeWhenUnfocused(win);
    win.blurNow();
    await settle();
    assert.equal(win.closed, true);
});

test("a quick blur and refocus keeps it open", async () => {
    const win = fakeWindow();
    closeWhenUnfocused(win);
    win.blurNow();
    win.focusNow();
    await settle();
    assert.equal(win.closed, false);
});

test("opening the custom color picker keeps it open until focus returns", async () => {
    const win = fakeWindow();
    closeWhenUnfocused(win);
    win.clickOn(new FakeInput("color"));
    win.blurNow(); // the native color dialog takes focus
    await settle();
    assert.equal(win.closed, false);
    win.focusNow(); // dialog closed
    win.blurNow(); // then a click elsewhere
    await settle();
    assert.equal(win.closed, true);
});

test("doesn't close while still opening (before it ever had focus)", async () => {
    const win = fakeWindow({ focused: false });
    closeWhenUnfocused(win);
    win.dispatchEvent(new Event("blur"));
    await settle();
    assert.equal(win.closed, false);
    win.focusNow();
    win.blurNow();
    await settle();
    assert.equal(win.closed, true);
});
