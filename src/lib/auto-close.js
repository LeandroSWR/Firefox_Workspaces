// Popup windows (editor, search) close when you click outside them, like Opera's panels.
// A native dialog the page opens itself (the custom color picker) also takes focus away,
// so focus leaving while one of those is open doesn't count.

export function closeWhenUnfocused(win = window) {
    let dialogOpen = false;
    win.document.addEventListener(
        "click",
        (e) => {
            if (e.target instanceof win.HTMLInputElement && e.target.type === "color")
                dialogOpen = true;
        },
        true,
    );
    win.addEventListener("focus", () => {
        dialogOpen = false;
    });
    const arm = () =>
        win.addEventListener("blur", () => {
            // Let focus settle: a blur straight into our own dialog, or a quick refocus, stays open.
            setTimeout(() => {
                if (!dialogOpen && !win.document.hasFocus()) win.close();
            }, 100);
        });
    // Only once we've actually had focus, so it can't close while it is still opening.
    if (win.document.hasFocus()) arm();
    else win.addEventListener("focus", arm, { once: true });
}
