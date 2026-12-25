import { createDemoTrack } from "./demo-tracks.js";
import { installShortcuts } from "./shortcuts.js";

type DeckId = "a" | "b";
export type DeckState = "empty" | "loading" | "ready" | "playing" | "paused" | "ended" | "error";

const DECK_IDS: readonly DeckId[] = ["a", "b"];
const STATE_LABELS: Record<DeckState, string> = {
  empty: "Empty",
  loading: "Loading…",
  ready: "Ready",
  playing: "Playing",
  paused: "Paused",
  ended: "Ended",
  error: "Cannot play",
};
const NO_TRACK = new Set(["starting", "empty", "error"]);

function deckElement(id: DeckId) {
  return document.querySelector<HTMLElement>(`[data-deck="${id}"]`)!;
}

export function deckHasTrack(id: DeckId) {
  return !NO_TRACK.has(deckElement(id).dataset.state ?? "starting");
}

export function renderDeckState(id: DeckId, state: DeckState) {
  const label = STATE_LABELS[state];
  const playing = state === "playing";
  deckElement(id).dataset.state = state;
  document.querySelector(`#deck-${id}-state`)!.textContent = label;
  document.querySelector(`#deck-${id}-tab-state`)!.textContent = label;
  document.querySelector<HTMLElement>(`#deck-${id}-tab`)!.dataset.state = state;
  document.querySelector(`#deck-${id}-play`)!.textContent = playing ? "Ⅱ Pause" : "▶ Play";

  const dockButton = document.querySelector<HTMLButtonElement>(`#dock-play-${id}`)!;
  dockButton.disabled = !deckHasTrack(id);
  dockButton.textContent = `${playing ? "Ⅱ" : "▶"} ${id.toUpperCase()}`;
  dockButton.setAttribute("aria-label", `${playing ? "Pause" : "Play"} Deck ${id.toUpperCase()}`);
  renderStartHint();
}

export function renderDeckMessage(id: DeckId, message: string | null) {
  const element = document.querySelector<HTMLElement>(`#deck-${id}-message`)!;
  element.textContent = message ?? "";
  element.hidden = message === null;
}

export function showDeck(id: DeckId) {
  document.querySelector<HTMLElement>(".mixer")!.dataset.shownDeck = id;
  for (const deckId of DECK_IDS) {
    document.querySelector(`#deck-${deckId}-tab`)!.setAttribute("aria-pressed", String(deckId === id));
  }
}

export function showMixerFailure() {
  const failure = document.querySelector<HTMLElement>("#mixer-failure")!;
  failure.textContent =
    "The mixer could not start. Reload the page. If that does not help, use a current version of Chrome, Edge, Firefox or Safari.";
  failure.hidden = false;
  document.querySelector<HTMLElement>("#start-hint")!.hidden = true;
  for (const id of DECK_IDS) {
    document.querySelector(`#deck-${id}-state`)!.textContent = "Not available";
    document.querySelector(`#deck-${id}-tab-state`)!.textContent = "Not available";
  }
}

export function enableDeckLoading() {
  for (const id of DECK_IDS) {
    document.querySelector<HTMLInputElement>(`#deck-${id}-file`)!.disabled = false;
  }
  document.querySelector<HTMLButtonElement>("#load-demo")!.disabled = false;
}

export function installDesk(library) {
  for (const id of DECK_IDS) {
    document.querySelector(`#deck-${id}-tab`)!.addEventListener("click", () => showDeck(id));
    document.querySelector(`#dock-play-${id}`)!.addEventListener("click", () => {
      document.querySelector<HTMLButtonElement>(`#deck-${id}-play`)!.click();
    });
    document.querySelector(`#deck-${id}-tempo-reset`)!.addEventListener("click", () => {
      const tempo = document.querySelector<HTMLInputElement>(`#deck-${id}-tempo`)!;
      tempo.value = "0";
      tempo.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  document.querySelector("#load-demo")!.addEventListener("click", () => {
    const emptyDecks = DECK_IDS.filter((id) => !deckHasTrack(id));
    for (const id of emptyDecks) {
      if (!library?.placeOnDeck(createDemoTrack(id), id)) {
        renderDeckMessage(id, "This browser cannot load the demo track. Choose a file instead.");
      }
    }
    showDeck(emptyDecks[0] ?? "a");
  });

  // A file dropped beside a deck would otherwise replace the page and stop the mix.
  for (const eventName of ["dragover", "drop"] as const) {
    window.addEventListener(eventName, (event) => {
      if (!event.defaultPrevented && event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "none";
      }
    });
  }

  installShortcuts();
}

function renderStartHint() {
  const missing = DECK_IDS.filter((id) => !deckHasTrack(id));
  document.querySelector<HTMLElement>("#start-hint")!.hidden = missing.length === 0;
  if (missing.length !== 1) {
    return;
  }
  const deck = `Deck ${missing[0]!.toUpperCase()}`;
  const lead = document.createElement("strong");
  lead.textContent = `Now load a track into ${deck}.`;
  document.querySelector("#start-hint-text")!.replaceChildren(
    lead,
    " Then press Play on both and move the crossfader to blend from one to the other.",
  );
  document.querySelector("#load-demo")!.textContent = `Load a demo track into ${deck}`;
}
