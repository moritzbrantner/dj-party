import assert from "node:assert/strict";
import test from "node:test";

import { createDemoTrack } from "./demo-tracks.js";
import { isSupportedAudioFile } from "./library.js";

test("demo tracks are audible mono WAV files the deck loader accepts", async () => {
  for (const deckId of ["a", "b"]) {
    const file = createDemoTrack(deckId);
    assert.equal(isSupportedAudioFile(file), true);

    const view = new DataView(await file.arrayBuffer());
    assert.equal(view.getUint32(0, false), 0x52494646);
    assert.equal(view.getUint16(22, true), 1);
    assert.equal(view.getUint32(40, true), file.size - 44);

    let peak = 0;
    for (let offset = 44; offset < file.size; offset += 2) {
      peak = Math.max(peak, Math.abs(view.getInt16(offset, true)));
    }
    assert.ok(peak > 0x7fff * 0.7 && peak < 0x7fff);
  }
});

test("a demo track is identical on every visit", async () => {
  const [first, second] = [createDemoTrack("a"), createDemoTrack("a")];
  assert.equal(first.lastModified, second.lastModified);
  assert.deepEqual(new Uint8Array(await first.arrayBuffer()), new Uint8Array(await second.arrayBuffer()));
});
