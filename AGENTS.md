# DJ Party agent guide

DJ Party is a browser-first DJ application with a Rust core. The long-term direction is collaborative mixing, with session setup and signaling delegated to `multiplayer-setup-service` rather than reimplemented here.

## Read before changing

- Track import, library, analysis cache, audio graph, monitoring or output routing: [browser adapter rules](docs/browser-adapter.md).
- Multiplayer setup, shared mixer, shared playback or track transfer: [shared session rules](docs/shared-session.md).
- Before handing over any browser change: [browser acceptance](docs/browser-acceptance.md).

## Ownership boundaries

- Rust is authoritative for deterministic mixer state and mix calculations.
- Rust is authoritative for DJ Party's tempo/rate policy, effective-BPM and BPM-sync surface, beat/bar position, phase-sync planning, cue quantization, beat jumps, beat-loop policy, per-deck EQ/filter parameter semantics, and headphone-monitor gain semantics. Reusable pure audio calculations such as equal-power crossfade gains, tempo/rate conversion, tempo-only BPM-sync math, generic beat-loop selection, waveform extrema, generic filter coefficients, and DSP primitives belong to shared audio/math layers and must be consumed rather than duplicated here.
- `audio-analysis` remains authoritative for BPM, beat-grid, downbeat, Fourier, related reusable analysis semantics, and reusable policy-neutral audio/DJ calculations.
- The browser adapter owns browser-only capabilities: local file/folder/ZIP/M3U selection, browser-local IndexedDB track/playlist/cache storage, bounded archive extraction, audio decoding, object URLs, Web Audio nodes, media-element playback, pitch-preservation/key-lock behavior, physical audio-output selection, DOM rendering, workers, and applying Rust-produced transport/gain/tone plans.
- Do not duplicate Rust mixer, monitor, transport, or tone-policy formulas in the browser adapter.
- Browser application source is TypeScript under `web/`. Runtime `.js` modules are emitted into `.web-build/` and copied into the Pages artifact; generated browser JavaScript must not be committed as a second source of truth. Keep `.js` import specifiers in TypeScript when they name the emitted browser modules.
- Semantic TypeScript checking stays enabled for browser source. Generated-Wasm bindings and browser APIs may use narrow boundary declarations, but do not disable checking globally or replace class shapes with open-ended index signatures merely to silence the compiler.
- Beat-dependent controls must fail closed outside the verified beat-grid horizon; never silently snap to stale analyzed data.
- Local library blobs, playlists, cached analysis, decoded PCM, cue definitions, hot-cue definitions, loop definitions, tone state, and monitor state stay local by default. The only track-byte exception is the explicit verified [track transfer](docs/shared-session.md#track-transfer), and received bytes must return to the existing browser-local library rather than creating a second store.

## Checks

```sh
npm install --no-package-lock --ignore-scripts
cargo fmt --all --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
npm run typecheck
npm run test:web
bash scripts/build-pages.sh
```

Do not weaken a check to make a change mergeable.
