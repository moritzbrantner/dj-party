# Browser acceptance

The browser app is acceptable when all of these hold:

1. `cargo fmt --all --check`
2. `cargo clippy --all-targets --all-features -- -D warnings`
3. `cargo test --all-features`
4. `npm run typecheck` passes for the browser TypeScript source without disabling semantic checking or relying on generated JavaScript as source.
5. `npm run test:web` compiles the TypeScript browser modules and passes deterministic library/archive/cache/multiplayer/mixer/playback/asset-transfer contracts against the emitted `.js` graph.
6. `bash scripts/build-pages.sh`
7. the built Pages artifact contains the generated Rust/WASM package and all emitted local browser modules/assets, including multiplayer setup, mixer authority, shared-playback authority, verified asset-transfer authority/UI, exact-track identity, track-library, archive/playlist import, analysis-cache, deck-effects, and headphone-monitor routing assets
8. multi-file/folder/ZIP imports stay browser-local, duplicate audio imports still collapse through the canonical track importer, and saved/playlist tracks load through the existing deck file path
9. ZIP relevant entries are bounded and CRC-verified, remote playlist references are not fetched, and unsupported archive features fail closed
10. cached waveform/rhythm results are content-addressed/versioned and a cache miss, stale record, or cache failure falls back to normal worker analysis
11. multiplayer setup consumes an exact-commit reusable service client, uses mesh topology, enables content sharing only through the pinned reusable `GameFiles` capability, and never exposes participant capability tokens in DJ Party state/URLs
12. only verified DJ Party peers can enter DJ Party shared application protocols; unverified reliable messages remain outside mixer/playback/asset-offer state and host asset providers return no bytes for unverified peers
13. mixer authority covers host canonical sequencing, per-peer request replay protection, snapshot reconciliation, stale/non-host rejection, and feedback-free reuse of existing mixer/effects handlers
14. playback authority covers exact SHA-256 track identity, host sequencing, per-peer replay protection across state and performance requests, bounded three-sample clock alignment, contiguous canonical commands, late-join/gap snapshots, mismatched-track failure, shared loop activation/exit validated against the local Rust beat-loop plan, host-replayed beat jumps, and bounded cue/hot-cue/phase-sync seek intents
15. track bytes never enter mixer/playback messages; they may cross only the explicit reusable verified content-transfer path after sender and receiver consent, while decoded PCM, library storage, capability tokens, physical output routing, monitor controls, cue definitions, hot-cue definitions, cue slots, and cue labels remain local
16. the mixer exposes only the bounded local playback bridge needed to capture/apply media-element transport; networking code must not reach into WebAudio graphs or duplicate transport math
17. BPM Sync remains tempo-only while Phase Sync explicitly owns the local transport seek needed for phase alignment
18. per-deck tone controls use Rust-owned parameter plans, exact center filter state is a bypass, and both master and pre-fader cue consume the same tone-shaped signal
19. browsers without usable audio-output selection keep monitoring disabled without weakening or redirecting normal master playback

Do not weaken these checks to make a change mergeable.
