type ShortcutAction = { click: string } | { crossfader: number } | { center: true } | { help: true };

export type Shortcut = {
  key: string;
  shown: string;
  group: "Deck A" | "Deck B" | "Crossfader" | "Page";
  label: string;
  action: ShortcutAction;
};

const CROSSFADER_STEP = 10;

function deckShortcuts(deckId: "a" | "b", keys: { play: string; cue: string; setCue: string; align: string; hot: string }) {
  const group = deckId === "a" ? "Deck A" : "Deck B";
  const press = (key: string, label: string, click: string): Shortcut => ({
    key,
    shown: key.toUpperCase(),
    group,
    label,
    action: { click },
  });
  return [
    press(keys.play, "Play or pause", `#deck-${deckId}-play`),
    press(keys.cue, "Jump to the cue point", `#deck-${deckId}-cue`),
    press(keys.setCue, "Set the cue point", `#deck-${deckId}-set-cue`),
    press(keys.align, "Align beats to the other deck", `#deck-${deckId}-phase-sync`),
    ...[...keys.hot].map((key, index) =>
      press(key, `Hot cue ${index + 1}`, `#deck-${deckId}-hot-cue-controls [data-hot-cue="${index + 1}"]`),
    ),
  ];
}

export const SHORTCUTS: readonly Shortcut[] = [
  ...deckShortcuts("a", { play: "q", cue: "w", setCue: "e", align: "r", hot: "1234" }),
  ...deckShortcuts("b", { play: "p", cue: "o", setCue: "i", align: "u", hot: "7890" }),
  {
    key: "arrowleft",
    shown: "←",
    group: "Crossfader",
    label: "Move toward Deck A",
    action: { crossfader: -CROSSFADER_STEP },
  },
  {
    key: "arrowright",
    shown: "→",
    group: "Crossfader",
    label: "Move toward Deck B",
    action: { crossfader: CROSSFADER_STEP },
  },
  { key: "x", shown: "X", group: "Crossfader", label: "Center", action: { center: true } },
  { key: "?", shown: "?", group: "Page", label: "Show these shortcuts", action: { help: true } },
];

type KeyPress = Pick<KeyboardEvent, "key" | "repeat" | "ctrlKey" | "metaKey" | "altKey" | "defaultPrevented">;

export function shortcutForKey(event: KeyPress, focus: { typing: boolean; usesArrows: boolean }): Shortcut | null {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || focus.typing) {
    return null;
  }
  const key = event.key.toLowerCase();
  const shortcut = SHORTCUTS.find((candidate) => candidate.key === key);
  if (!shortcut) {
    return null;
  }
  const isArrow = "crossfader" in shortcut.action;
  if (isArrow ? focus.usesArrows : event.repeat) {
    return null;
  }
  return shortcut;
}

export function installShortcuts() {
  const crossfader = document.querySelector<HTMLInputElement>("#crossfader")!;
  const dialog = createDialog();

  const moveCrossfader = (value: number) => {
    crossfader.value = String(value);
    crossfader.dispatchEvent(new Event("input", { bubbles: true }));
  };

  for (const { action, key, shown } of SHORTCUTS) {
    if ("click" in action) {
      const button = document.querySelector<HTMLElement>(action.click)!;
      button.setAttribute("aria-keyshortcuts", key);
      button.dataset.key = shown;
    }
  }

  document.querySelector("#open-shortcuts")!.addEventListener("click", () => dialog.showModal());
  crossfader.addEventListener("dblclick", () => moveCrossfader(0));

  document.addEventListener("keydown", (event) => {
    if (document.querySelector("dialog[open]")) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const shortcut = shortcutForKey(event, {
      typing: Boolean(target?.matches("input:not([type=range], [type=checkbox], [type=file]), select, textarea")),
      usesArrows: Boolean(target?.matches("input[type=range]")),
    });
    if (!shortcut) {
      return;
    }

    event.preventDefault();
    const { action } = shortcut;
    if ("click" in action) {
      document.querySelector<HTMLElement>(action.click)?.click();
    } else if ("crossfader" in action) {
      moveCrossfader(Number(crossfader.value) + action.crossfader);
    } else if ("center" in action) {
      moveCrossfader(0);
    } else {
      dialog.showModal();
    }
  });
}

function createDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "settings-dialog shortcuts-dialog";
  dialog.setAttribute("aria-labelledby", "shortcuts-title");
  dialog.innerHTML = `<div class="settings-dialog-header">
      <h2 id="shortcuts-title">Keyboard shortcuts</h2>
      <button class="settings-close" type="button" aria-label="Close shortcuts">×</button>
    </div>
    <div class="shortcut-groups"></div>`;

  const groups = dialog.querySelector(".shortcut-groups")!;
  for (const group of new Set(SHORTCUTS.map((shortcut) => shortcut.group))) {
    const rows = SHORTCUTS.filter((shortcut) => shortcut.group === group)
      .map(({ shown, label }) => `<div><dt><kbd>${shown}</kbd></dt><dd>${label}</dd></div>`)
      .join("");
    groups.insertAdjacentHTML("beforeend", `<section><h3>${group}</h3><dl>${rows}</dl></section>`);
  }

  dialog.querySelector(".settings-close")!.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  document.body.append(dialog);
  return dialog;
}
