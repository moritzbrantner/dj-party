# Shared session rules

Rules for multiplayer setup, shared mixing, shared playback and track transfer. The
[README](../README.md#architecture) describes how the parts work together.

## Session setup

- Multiplayer session setup must use the reusable `LobbySession` client from `multiplayer-setup-service`; do not reimplement lobby HTTP, participant capability-token handling, signaling WebSockets, reconnect policy, ICE exchange, TURN credential handling, or WebRTC link establishment in DJ Party.
- The reusable multiplayer browser client must be pinned to an exact reviewed source commit. Do not switch DJ Party to an unpinned `main`/latest module URL.
- DJ Party's setup adapter uses `mesh` topology. The reusable content channel may be enabled only when the exact-pinned `GameFiles` helper loads; DJ Party must not reimplement or directly call the low-level content sender.
- The setup service is rendezvous/control plane only. Mixer authority, DJ Party commands, audio state, tracks, chat, and content bytes must not move into the service backend. Explicit track bytes may cross only the service-created peer content channel.
- Public invite state may contain only the setup-service API base and public lobby code. Participant capability tokens must remain inside the reusable service client and must never be copied into DJ Party state, storage, logs, or URLs.

## Authority and message validation

- Shared application messages may flow only through already verified DJ Party reliable peer links. Ignore application messages from unverified peers and ignore unknown protocol versions/types.
- DJ Party shared-session authority is host-sequenced application state, not signaling-service or server audio authority. The current lobby host assigns monotonic canonical sequence numbers; guests submit monotonic per-peer requests; the host rejects stale/duplicate guest requests before rebroadcasting canonical state.
- Mixer-state convergence and playback convergence are separate protocols. A failure or resnapshot in one must not silently rewrite the sequencing rules of the other.
- Shared commands and snapshots must be strictly validated without numeric-string coercion. Invalid, stale, malformed, unknown, out-of-range, noncontiguous, or excessively old messages fail closed.
- Physical headphone/master output routing and monitor cue/mix/level always remain local hardware policy and never enter mixer or playback snapshots.

## Shared mixer

- A guest is not considered mixer-converged merely because it received a later command. It must receive a valid host mixer snapshot. New/reconnected guests explicitly request a snapshot once both the verified host link and local mixer adapter are ready.
- The shared mixer surface is crossfader, Deck A/B levels, tempo percentages, key lock, and Low/Mid/High/filter controls. Apply remote canonical changes through the existing local DOM/Rust/WebAudio control paths; do not duplicate mixer or tone formulas in the networking layer.

## Shared playback

- Shared playback may carry only bounded transport state plus an exact lowercase SHA-256 identity of the encoded local track bytes. The fingerprint proves identity; it is never permission to upload or fetch the track and must never be replaced by filename, title, duration, or other weak metadata identity.
- Track selection remains local. A remote play/pause/seek state may apply only when the receiving deck already has the same exact content identity. Missing or mismatched tracks fail closed and require a fresh host snapshot after the local track changes.
- Shared playback clock alignment uses bounded request/response samples to estimate the host clock and compensate command transit time. Clock estimation is synchronization metadata only; browser media elements remain the playback mechanism and the host remains a serializer rather than an audio-rendering authority.
- Playback snapshots are recovery/bootstrap state, not permission to transfer content. Late join/reconnect and canonical sequence gaps require a fresh snapshot before the guest reports aligned playback.
- Shared playback protocol v2 may carry a bounded 1/2/4/8-beat loop lifecycle together with exact-track transport state. The receiver must re-derive the requested loop through the local Rust-owned beat-loop planner and fail closed if the local analyzed beat window does not match the transmitted start/end bounds. Networking code must not invent or duplicate beat-loop arithmetic.
- Cue and hot-cue definitions remain local. Shared performance transport may carry only their normalized bounded target seek plus exact track identity; never share slot mappings, labels, or cue banks. Beat jumps must cross as bounded ±4/±8-beat semantic intents with the initiating pre-jump playhead, and the host must re-run them from that bounded origin through the existing Rust-owned beat-jump planner before broadcasting canonical playback. Phase Sync may share its resulting bounded seek while tempo remains mixer authority.

## Track transfer

- Track transfer is a separate protocol from mixer/playback state. The host must explicitly choose one currently loaded Deck A/B file to offer, and the guest must explicitly request/save that offer; neither side may auto-transfer based on playback state.
- Every offered track must use the reusable `GameFiles`/content-transfer path with a one-file trusted manifest, per-chunk hashes, and a full SHA-256 matching the exact encoded-byte playback identity. DJ Party must not duplicate chunk framing, flow control, or content verification.
- A host file provider must fail closed for peers that have not completed the DJ Party compatibility handshake. A received verified track may be saved through the existing local-library importer but must not be auto-loaded into a deck.
