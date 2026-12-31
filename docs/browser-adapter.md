# Browser adapter rules

Rules for `web/` code that imports, stores, analyses and plays local tracks. What
belongs to Rust and what to the browser is in [AGENTS.md](../AGENTS.md).

## Track import and library

- ZIP import is only an ingestion adapter. Extracted audio must go through the existing idempotent track importer; archive code must not create an independent track identity or deck-loading path.
- ZIP extraction must remain fail-closed and bounded. Reject encrypted, multi-disk, ZIP64, malformed, oversized, unsupported-compression, truncated, and CRC-mismatched relevant entries rather than partially trusting them.
- M3U/M3U8 import is local-reference metadata only. Never fetch remote playlist URLs; unmatched references stay unavailable. Playlist actions must call the existing saved-track deck loader.
- The browser-local music collection must reuse the existing deck file-selection/loading path when loading a saved track. Do not duplicate deck reset, analysis, transport, or mixer semantics inside the library adapter.
- A file chosen or dropped on a deck is saved only after that deck reports that it can play it (`subscribeDeckLoads`). Files the library places on a deck itself (saved, playlist and demo tracks) are not saved again.
- Local library import must be idempotent for the same file identity; re-importing the same track must not create duplicate collection rows.

## Analysis cache

- Cached track analysis is an optimization, never authority. Cache keys must include content-derived identity, sample-rate semantics, and an explicit analysis namespace; stale/malformed entries must be ignored and cache read/write failures must fall back to normal analysis.
- Analysis caching must not move BPM, beat-grid, downbeat, waveform, Fourier, or related algorithm authority out of the existing Rust/shared-audio path.

## Audio graph, monitoring and output

- Per-deck EQ/filter nodes must sit before the master/cue split. Headphone cue therefore hears channel tone while remaining pre-fader. Do not apply independent EQ/filter state to the cue branch.
- The browser may apply Rust-produced tone parameters to native Web Audio `BiquadFilterNode`s, but it must not duplicate DJ Party's knob mapping, gain ranges, sweep curve, or generic coefficient-design algorithms.
- Headphone cue branches are pre-fader. The monitor's Master contribution must follow the existing Rust-owned post-fader deck gains rather than duplicate crossfader or deck-level math in the browser adapter.
- Audio-output routing must fail closed: when a separate permitted sink cannot be selected or disappears, stop that monitor route without changing the master playback route.
