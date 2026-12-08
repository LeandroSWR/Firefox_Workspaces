// Preset workspace icons (Lucide line icons bundled in src/icons/presets/).

export const PRESET_ICONS = [
    "star",
    "house",
    "briefcase",
    "shopping-bag",
    "tv",
    "plane",
    "soup",
    "file-text",
    "face-slightly-smiling",
    "gamepad-2",
    "book-open",
    "gift",
    "person-cycling",
    "car",
    "crown",
    "sun",
    "moon",
    "cat",
    "heart",
    "hourglass",
    "leaf",
    "list",
    "rocket",
    "skull",
    "eighth-notes",
    "code",
    "graduation-cap",
    "film",
];

// Shown on the editor's last tile until an emoji is picked.
export const CUSTOM_TILE_ICON = "face-slightly-smiling-plus";

const PREFIX = "lucide:";

export function presetName(icon) {
    return typeof icon === "string" && icon.startsWith(PREFIX)
        ? icon.slice(PREFIX.length)
        : null;
}

export const isPresetIcon = (icon) => PRESET_ICONS.includes(presetName(icon));

export const presetIcon = (name) => PREFIX + name;

// Text labels (menus, selects) can't draw a preset icon, so they show just the name.
export function menuLabel(ws) {
    return isPresetIcon(ws.icon) ? ws.name : `${ws.icon}  ${ws.name}`;
}
