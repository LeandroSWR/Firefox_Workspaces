// Regenerates src/edit/emoji.json from tools/emoji-test.txt (Unicode's emoji list).
import { readFileSync, writeFileSync } from "node:fs";
import { parseEmojiTest } from "../src/lib/emoji-data.js";

const groups = parseEmojiTest(
    readFileSync(new URL("./emoji-test.txt", import.meta.url), "utf8"),
);
writeFileSync(
    new URL("../src/edit/emoji.json", import.meta.url),
    JSON.stringify({ groups }),
);
for (const g of groups) console.log(`${g.name}: ${g.emoji.length}`);
