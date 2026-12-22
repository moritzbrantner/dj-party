const SEEK_SETTLE_TIMEOUT_MS = 2_000;
const LOOP_WRAP_TOLERANCE_SECONDS = 0.15;

/**
 * Media elements report a seek asynchronously, usually tens of milliseconds after
 * `currentTime` is assigned. Callers that must not mistake their own seek for a user
 * action have to wait for that event, not merely for the next task.
 */
export function seekSettled(audio, timeoutMs = SEEK_SETTLE_TIMEOUT_MS): Promise<void> {
  if (!audio.seeking) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const events = ["seeked", "emptied", "error"];
    const finish = () => {
      clearTimeout(timer);
      for (const eventName of events) {
        audio.removeEventListener(eventName, finish);
      }
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    for (const eventName of events) {
      audio.addEventListener(eventName, finish);
    }
  });
}

/** Applies a play/pause state after a seek and resolves once its media events have fired. */
export async function applyMediaPlayState(audio, playing, play) {
  if (playing) {
    await play();
  } else {
    audio.pause();
  }
  await seekSettled(audio);
  return playing ? !audio.paused : true;
}

/**
 * Reports user-visible transport changes. An active loop wraps by seeking, and every
 * participant wraps on its own, so those seeks are not transport changes.
 */
export function subscribeMediaTransport(audio, loopWrapTarget, listener) {
  const notify = (event) => {
    if (event.type === "seeked") {
      const target = loopWrapTarget();
      if (target !== null && Math.abs(audio.currentTime - target) <= LOOP_WRAP_TOLERANCE_SECONDS) {
        return;
      }
    }
    listener();
  };
  const events = ["play", "pause", "seeked"];
  for (const eventName of events) {
    audio.addEventListener(eventName, notify);
  }
  return () => {
    for (const eventName of events) {
      audio.removeEventListener(eventName, notify);
    }
  };
}
