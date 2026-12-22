import assert from "node:assert/strict";
import test from "node:test";

import { CollaborativePlaybackAdapter } from "./collaborative-playback.js";
import { applyMediaPlayState, subscribeMediaTransport } from "./media-transport.js";

const TRACK_A = "a".repeat(64);
const SEEK_MS = 15;

test("a remotely applied seek is not submitted back when the media element reports it late", async () => {
  const audio = new FakeAudio();
  const coordinator = new FakeCoordinator();
  const adapter = new CollaborativePlaybackAdapter({ mixerModule: mixerFor(audio), coordinator });
  adapter.trackContentIds.set("a", TRACK_A);
  await adapter.install();

  const state = { trackContentId: TRACK_A, positionSeconds: 30, durationSeconds: 240, playbackRate: 1, loop: null };
  assert.equal(await adapter.applyDeckState("a", { ...state, playing: true }), true);
  await delay(SEEK_MS * 3);
  assert.equal(await adapter.applyDeckState("a", { ...state, playing: false }), true);
  await delay(SEEK_MS * 3);
  assert.deepEqual(coordinator.submitted, []);

  audio.currentTime = 60;
  await delay(SEEK_MS * 3);
  assert.deepEqual(coordinator.submitted.map(({ positionSeconds }) => positionSeconds), [60]);
  adapter.destroy();
});

test("loop wraps stay local while a seek elsewhere is reported", async () => {
  const audio = new FakeAudio();
  let wrapTarget = null;
  const reported = [];
  const unsubscribe = subscribeMediaTransport(
    audio,
    () => {
      const target = wrapTarget;
      wrapTarget = null;
      return target;
    },
    () => reported.push(audio.currentTime),
  );

  audio.currentTime = 10;
  wrapTarget = 10;
  await delay(SEEK_MS * 3);
  assert.deepEqual(reported, []);

  audio.currentTime = 11;
  await delay(SEEK_MS * 3);
  assert.deepEqual(reported, [11]);
  unsubscribe();
});

function mixerFor(audio) {
  return {
    captureDeckTransport: () => ({
      playing: !audio.paused,
      positionSeconds: audio.currentTime,
      durationSeconds: 240,
      playbackRate: 1,
      loopActive: false,
      loop: null,
    }),
    subscribeDeckTransport: (deckId, listener) =>
      deckId === "a" ? subscribeMediaTransport(audio, () => null, listener) : () => {},
    applyDeckTransport: (_deckId, state) => {
      audio.currentTime = state.positionSeconds;
      return applyMediaPlayState(audio, state.playing, () => audio.play());
    },
  };
}

class FakeAudio extends EventTarget {
  paused = true;
  seeking = false;
  #time = 0;

  get currentTime() {
    return this.#time;
  }

  set currentTime(value) {
    this.#time = value;
    this.seeking = true;
    setTimeout(() => {
      this.seeking = false;
      this.dispatchEvent(new Event("seeked"));
    }, SEEK_MS);
  }

  async play() {
    this.paused = false;
    this.dispatchEvent(new Event("play"));
  }

  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
}

class FakeCoordinator extends EventTarget {
  submitted = [];

  registerPlayback() {
    return () => {};
  }

  submitLocalDeckState(_deckId, state) {
    this.submitted.push(state);
    return true;
  }

  snapshot() {
    return { active: false };
  }
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
