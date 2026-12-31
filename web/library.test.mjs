import assert from "node:assert/strict";
import test from "node:test";

import { IDBFactory } from "fake-indexeddb";

import { formatFileSize, installTrackLibrary, isSupportedAudioFile, trackIdForFile } from "./library.js";

test("audio file detection accepts MIME types and known extensions", () => {
  assert.equal(isSupportedAudioFile({ name: "set.mp3", type: "" }), true);
  assert.equal(isSupportedAudioFile({ name: "recording.bin", type: "audio/flac" }), true);
  assert.equal(isSupportedAudioFile({ name: "cover.jpg", type: "image/jpeg" }), false);
});

test("track ids are stable for the same file identity and change for distinct files", () => {
  const base = { name: "track.wav", size: 1234, lastModified: 99 };
  assert.equal(trackIdForFile(base), trackIdForFile({ ...base }));
  assert.notEqual(trackIdForFile(base), trackIdForFile({ ...base, size: 1235 }));
  assert.notEqual(trackIdForFile(base), trackIdForFile({ ...base, lastModified: 100 }));
});

test("explicit archive paths distinguish otherwise identical files without changing normal identities", () => {
  const base = { name: "track.wav", size: 1234, lastModified: 99 };
  const ordinary = trackIdForFile(base);
  assert.equal(ordinary, trackIdForFile({ ...base }));
  assert.notEqual(trackIdForFile(base, "set-a/track.wav"), trackIdForFile(base, "set-b/track.wav"));
  assert.equal(trackIdForFile(base, "set-a\\track.wav"), trackIdForFile(base, "set-a/track.wav"));
});

test("file sizes are formatted for collection metadata", () => {
  assert.equal(formatFileSize(0), "0 B");
  assert.equal(formatFileSize(1024), "1.00 KB");
  assert.equal(formatFileSize(12 * 1024 * 1024), "12.0 MB");
});

test("a file chosen on a deck is saved only once the deck has loaded it", async () => {
  const page = await openPage();

  const broken = audioFile("broken.mp3");
  page.chooseOnDeck("a", broken);
  await page.decks.a.settle(false);
  assert.deepEqual(await savedTrackNames(), []);

  const good = audioFile("good.mp3");
  page.chooseOnDeck("a", good);
  await page.decks.a.settle(true);
  assert.deepEqual(await savedTrackNames(), ["good.mp3"]);
});

test("loading a saved track into a deck does not save it again", async () => {
  const page = await openPage();
  const { added } = await page.library.importFiles([
    audioFile("plain.mp3"),
    // A track from an archive keeps its path in its id, so the file the deck gets has another id.
    { file: audioFile("night.mp3"), path: "set/night.mp3" },
  ]);

  for (const record of added) {
    await page.library.loadIntoDeck(record.id, "b");
    assert.equal(page.decks.b.file.name, record.name);
    await page.decks.b.settle(true);
  }

  assert.deepEqual(await savedTrackNames(), ["night.mp3", "plain.mp3"]);
});

function audioFile(name) {
  return new File([`bytes of ${name}`], name, { type: "audio/mpeg", lastModified: 7 });
}

/** A page with both deck file inputs, an empty track store and decks that report like the mixer's. */
async function openPage() {
  globalThis.indexedDB = new IDBFactory();
  const inputs = { a: new FakeFileInput(), b: new FakeFileInput() };
  globalThis.DataTransfer = FakeDataTransfer;
  globalThis.document = {
    head: { append() {} },
    createElement: () => ({ dataset: {} }),
    querySelector: (selector) => inputs[selector.match(/^#deck-([ab])-file$/)?.[1]] ?? null,
  };

  const library = installTrackLibrary();
  await library.ready;
  const report = (load) => library.saveDeckLoad(load);
  return {
    library,
    decks: { a: new FakeDeck("a", inputs.a, report), b: new FakeDeck("b", inputs.b, report) },
    chooseOnDeck(deckId, file) {
      inputs[deckId].files = [file];
      inputs[deckId].dispatchEvent(new Event("change", { bubbles: true }));
    },
  };
}

/** The names "Your tracks" offers on the next visit. */
async function savedTrackNames() {
  const library = installTrackLibrary();
  await library.ready;
  return library.records.map((record) => record.name).sort();
}

class FakeFileInput extends EventTarget {
  files = [];
}

class FakeDataTransfer {
  files = [];
  items = { add: (file) => this.files.push(file) };
}

/** Takes a file from its input like the mixer's deck and reports whether it could play it. */
class FakeDeck {
  file = null;

  constructor(id, input, report) {
    this.id = id;
    this.report = report;
    input.addEventListener("change", () => {
      [this.file] = input.files;
    });
  }

  settle(loaded) {
    return this.report({ deckId: this.id, file: this.file, loaded });
  }
}
