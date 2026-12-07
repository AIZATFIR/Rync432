# Rync Player & Listen Together — Product Requirements

**Status:** Rebuild in progress; local build verified, device sync matrix pending  
**Date:** 2026-12-08  
**Product:** Rync (`rync.zafir.my.id`)  
**Audience:** Product, design, frontend, audio/network engineering

## 1. Product decision

Rync is a music player first. A listener can discover a track, play it, manage a personal library and queue, then invite friends into the same listening session. The shared room is Rync's flagship: members join from a link, see readiness, and hear the same supported audio source on their own devices with playback scheduled against a shared timeline.

The visual reference is Kuro's restrained, music-led presentation. Rync uses its own name, behavior and identity. Existing vanilla UI is not a visual template; existing server, queue, room signaling, source adapters, WebRTC mesh, clock sync and audio engine are the technical baseline to inspect and preserve where they meet the new contracts.

### Product promise

> Play music alone or with friends. Rync tells you what is ready, what is playing and what needs attention.

### Product principles

1. **Content leads:** artwork, track, artist, queue and playback occupy the attention; chrome stays quiet.
2. **One player:** solo and room sessions share transport and queue concepts.
3. **Fast feedback:** local intent is immediate; network confirmation is visible and recoverable.
4. **Honest synchronization:** measure and report browser/network performance; never claim perfect sync.
5. **Guest-first:** create/join rooms and use core playback without account login.
6. **Real sources only:** no fabricated charts, tracks, metrics or unavailable actions.
7. **Rync identity:** monochrome ink/paper surfaces with restrained Rock Blue/Venice Blue accents; no green, neon glow, or decorative gradients.

## 2. Problem statement

Rync currently exposes technical boundaries to listeners: search, YouTube, the queue, player and Listen Together feel like separate features. The current visual hierarchy gives controls and forms more weight than music. Room starts also wait on source-specific work, while YouTube clients each initialize an independent iframe player. That path does not share one decoded audio buffer and is not equivalent to Web Audio's scheduled-buffer path.

The rebuild has two equal outcomes:

- A complete, responsive music-player frontend with Home, Search, Library, queue and Now Playing.
- A reliable shared-room flow where supported audio can be prepared, acknowledged and scheduled without indefinite waits.

## 3. Evidence and constraints

Repository evidence observed during planning:

- `public/js/network/CloudMesh.js::loadTrackBuffer()` detects YouTube tracks, marks the route `youtube`, emits `YOUTUBE_TRACK_REQUESTED`, and returns before local/P2P buffer preparation.
- `public/js/music/YouTubeEmbedPlayer.js::playAt()` awaits `ensurePlayer()` before it schedules the target. `ensurePlayer()` may wait for policy lookup and the YouTube IFrame API/player readiness (bounded timeout currently exists).
- `server/server.js` `SCHEDULE_PLAY` assigns a fixed 500 ms future start by default.
- `public/js/audio/AudioEngine.js::schedulePlayAtServerTime()` has a different Web Audio buffer-scheduling path, and stores a pending start when no buffer exists.
- `api/yt-stream.js` rejects YouTube media extraction and requires the official embedded player.
- Existing build script validates plain JavaScript and static assets; it must be adapted if the frontend moves to Vite.

**CAUSE (fixed scheduling defect):** `api/room.js` previously set `next_track` and `prev_track` targets to `now + 800` when the server received the mutation; the host only broadcast the scheduled play after the HTTP response. A slow request could consume part or all of that fixed window. Evidence: server target assignment at `api/room.js:996,1029`; the pre-fix regression `roomAuthority.test.js` failed because the server replaced the host target with its fixed `now + 800`, and now passes (`tests/roomAuthority.test.js:1076-1090`). The server accepts valid targets 200–5,000 ms ahead; `CloudMesh.js` derives 800–3,000 ms from measured clock RTT (`public/js/network/CloudMesh.js:162-165`).

**GUESS (reported overall delay/drift):** The old shared YouTube iframe path and starting before decoded-buffer readiness could contribute to the reported waits, since `loadTrackBuffer()` returned without a shared decoded audio buffer and `YouTubeEmbedPlayer.playAt()` waited for player readiness. That code path is removed from the active frontend and room playback now waits for selected-track readiness (`public/js/network/CloudMesh.js:167-192,1462-1470`; regression coverage `tests/cloudMesh.test.js:1180-1229`). No production device trace was available during this rebuild, so contribution to the reported real-world delay and achieved skew are not yet measured.

**Provider constraint:** YouTube search metadata may support discovery, but the YouTube Data API does not provide an authorized audio-only stream. The product will not scrape/extract, download, cache or separate YouTube audio. Official embeds are a separate playback mode and cannot be represented as synchronized room audio. In a room, a track is playable only if the selected source can supply the same authorized audio data to the room playback engine. Unsupported items remain discoverable but are clearly marked and cannot silently start an iframe/video.

## 4. Goals and measures

Targets below are acceptance thresholds for the supported test conditions, not universal guarantees. Report device, browser, output, network, sample count, p50/p95/max and failures.

| ID | Measure | Target |
| --- | --- | ---: |
| G1 | Core navigation and player actions at widths 320–1920 px | No horizontal overflow; all primary actions reachable |
| G2 | Local Play/Pause/queue intent feedback | ≤100 ms |
| G3 | Queue revision convergence after server ACK | p95 ≤1 s across connected room clients |
| G4 | Healthy room join to visible authoritative room snapshot | p95 ≤3 s |
| G5 | Audio-buffer room start skew, 2–5 devices, same Wi-Fi, wired/built-in output | p95 ≤100 ms; collect at least 20 runs per matrix cell before public claim |
| G6 | Track preparation and P2P fallback | Bounded timeout; no indefinite waiting; explicit retry/fallback/error |
| G7 | Reconnect | Latest snapshot/revision restored ≤10 s after healthy-network recovery |
| G8 | Frontend baseline | React + TypeScript + Vite + Tailwind + shadcn/ui components build and serve in production mode |
| G9 | Accessibility | Keyboard path for core actions, visible focus, status not color-only, 44px touch targets, reduced motion, AA text contrast |
| G10 | Useful Home | Only real local history/library/provider results; no repeated seven-track fake rows or placeholder charts |

Bluetooth and backgrounded tabs are measured separately and excluded from G5 unless results support a distinct target.

## 5. Personas and primary journeys

- **Listener:** opens Rync, sees recent/liked/playlist content if available, searches, plays and queues without learning networking internals.
- **Host:** starts Listen Together from the current player, copies an invite link, sees guests prepare, and controls transport.
- **Guest:** follows the invite link, joins anonymously, unlocks audio with one gesture when required, sees current track/readiness, and adds to queue.
- **Recovering peer:** returns from a disconnect or suspended tab and is restored from an authoritative room snapshot rather than stale local guesses.

### Journey A: first playback

1. Home shows truthful recent/library content, useful discovery only when a provider returns real data, plus search.
2. Search by title/artist or paste a supported link. Results show source and capability (solo, room-compatible, metadata-only).
3. Play produces immediate selected/queued state, then resolving/preparing/buffering state.
4. Playback is reported only when the engine confirms it. On failure, preserve query and selection with retry/open-source action.
5. Mini-player remains available across primary screens.

### Journey B: room start

1. Start Listen Together from current player; keep current track, queue and position.
2. Create a room, produce a share URL and short code, and show host/member states.
3. Audio source preparation and room signaling proceed independently. Each device reports preparing, ready, blocked by gesture, failed, or playing.
4. Host starts when an eligible playback path is ready. The system chooses a start lead based on recent RTT/readiness and sends a future server timestamp; it does not wait on YouTube iframe boot.
5. A late peer joins from current authoritative position; it does not delay ready peers.

### Journey C: collaborative queue

1. Add action updates locally immediately and marks pending.
2. Server ACK assigns a revision; all clients converge to same ordering.
3. Conflict/reconnect triggers snapshot reconciliation, not duplicate insertion or silent rollback.
4. Failed mutation remains visible with retry/remove.

### Journey D: reload and recovery

1. Restore local library and preferences from browser storage.
2. Rejoin a room from invite/session URL only if valid; obtain full snapshot before applying new commands.
3. Preserve audio unlock state, selected track and queue intent; offer one-tap resume if the browser suspended playback.
4. On failed recovery, leave a usable player and explain retry/leave options.

## 5.1 UI and playback state table

| Surface | Before / empty | Waiting | Running / ready | Done | Cancelled / reloaded | Error |
| --- | --- | --- | --- | --- | --- | --- |
| Landing / guest | Show real Indonesia chart metadata and guest entry; no account wall or fabricated tracks | Chart has loading/error/empty states; consent is explicit only when absent or stale | Guest enters player without login; chart rows open YouTube and never pretend to be playable room audio | Player opens | Landing stays usable after reload | Provider/boot/consent storage error is actionable |
| Landing discovery | Empty or unavailable provider produces a useful guest path, never sample tracks | Announce chart loading | Show up to five API results with artwork/title/channel; row opens source on YouTube | External source opens; guest can continue into Rync | Reuse in-flight chart response on guest entry; abort on app unmount | Announce empty/error state and keep guest entry available |
| Home | Search/import actions; real library or provider content only | Show YouTube Data API Music-category loading state, not a blank gap | Recent/liked/local/playlists grouped from actual data; For You ranks returned videos using known artist/title signals and interleaves artists; duplicate entries are removed; Trending keeps provider order; category filters use visible title/channel text cues | Empty library still gives search/import path | Local library rehydrates; chart cache can be reused | Show provider-not-configured/quota/offline state and keep local actions available |
| Search | Search field and source limits | Debounced request with spinner; previous query is not erased | Stable metadata rows show source and capability | Empty query/results have a clear next step | Abort stale request; query stays editable | Preserve query and show mapped retry/provider message |
| Queue | Current and upcoming are distinct; empty queue invites search/import | Mutation is pending and visible | Revisioned server snapshot is canonical; solo queue is local | Queue remains playable after last item | Reconcile from latest snapshot after reconnect/reload | Rejected mutation stays recoverable; stale revision requests resnapshot |
| Listen Together | Create/join by link/code as guest; no video | Connecting and per-device Preparing/Blocked/Failed are distinct | Host/Ready peers can start; slow peers do not indefinitely block ready ones | Playing/Paused follows acknowledged room state | Rejoin from authoritative snapshot; a late peer catches up locally | P2P fallback or bounded terminal error; solo playback remains available |
| Track preparation | Source and room capability are clear before action | Loading/decoding is distinct from bytes received | READY is keyed to the selected track and only follows successful decode | Scheduled start uses shared server time | Old-track readiness is ignored after selection changes | Unsupported source/decode/timeout gives a specific message |

### Current implementation limits

- YouTube Home charts and Search require `YOUTUBE_DATA_API_KEY` in the server environment. Without it, the endpoint returns `PROVIDER_NOT_CONFIGURED`; the UI must say so and keep the local player usable. No fixed sample songs may fill the gap.
- The implementation waits up to 3,000 ms for the host's selected track to decode and gives peers a 200 ms readiness window after host readiness. This bounds host readiness work; it does not prove the multi-device audio-skew target. The required device matrix remains unmeasured.
- Chart rows are provider metadata and open the official YouTube page. They are not room-playable audio. For You reorders only those chart rows using artist matches from local likes and recent plays; with no recognized artist signals it preserves provider order. Trending always preserves provider order. Category chips match title/channel text heuristically and are not official YouTube genre classifications.
- Playlist tiles on Home and Library use up to four distinct real track covers from that playlist. Empty playlists use a quiet neutral fallback; they do not imply sample content.
- Room readiness labels and ready counts are scoped to the room's current track; a peer's READY/FAILED report for an older track is presented as preparing until it reports for the current track.
- Local audio import returns an outcome for each selected file; the active UI reports complete/partial failures globally, including failures that previously only appeared in the hidden legacy shell.
- Import outcomes separate device save from room sharing/playback. A guest upload during an active room stays in the local library without mutating a hidden solo queue; the UI says it is device-only. Host uploads go to the shared room and do not also mutate the solo queue.
- Playback and room-queue selection failures use app-wide feedback, and guest queue-play actions distinguish a sent request from a rejected request or a host start that is not ready.
- Sharing a room uses the clipboard when available, then opens a selectable-link dialog with retry and native share fallback when clipboard access is denied.

## 6. Scope and functional requirements

Priority key: **P0** required for rebuild acceptance; **P1** after stable core; **P2** future.

### P0 — player, discovery and library

- **FR-01 Player state:** one typed source-of-truth model for current track, play state, playback position, duration, volume, repeat, shuffle, source capability and readiness.
- **FR-02 Transport:** play/pause, previous/next, seek, volume/mute, repeat/shuffle, like, queue and expand Now Playing. No dead controls.
- **FR-03 Home:** user-specific recent, liked, playlists and resume sections appear only when backed by data. For You ranks real provider chart rows using locally known artist affinities; Trending preserves provider order, and category chips filter real rows by title/channel cues. Empty users receive a clear search/import CTA, not fake editorial data.
- **FR-04 Search:** debounced query with immediate typing, submit, cancel, recent query clear, typed provider states, stable results and retry. Search does not render room UI in its tab.
- **FR-05 Source capability:** each search/source item exposes `solo`, `room-audio`, `metadata-only`, or `unsupported` capability and source attribution. Room compatibility is checked before play/add.
- **FR-06 Library:** local-first likes, playlists, recently played and supported local uploads. Create/rename/delete playlist, add/remove/reorder/play/shuffle. Reload persistence on same browser profile. Explain local scope.
- **FR-07 Queue:** current/upcoming, play next, add to end, reorder by pointer/touch and keyboard controls, remove, clear upcoming with undo, empty state, attribution of room member who added it.
- **FR-08 Player chrome:** persistent mini-player does not cover navigation/safe area. Desktop sidebar/content/right queue as useful; mobile bottom nav and full-screen Now Playing.
- **FR-09 Theme:** dark and light themes; monochrome dominant; Rock Blue with a restrained Venice Blue secondary accent; remove green/neon glows. Respect contrast and user preference.
- **FR-10 shadcn/ui:** use project-owned shadcn/ui components for appropriate primitives (button, input, dialog/sheet, dropdown, tooltip, tabs, toast/status); use Radix behavior and Tailwind tokens. Avoid introducing duplicate component kits for the same role.
- **FR-11 Content hierarchy:** artwork and music information lead. No decorative stat cards, excessive outlines, glowing effects, repeated generic cards, or oversized product copy.
- **FR-12 Responsive/accessibility:** 320 px to desktop, pointer/touch/keyboard, visible focus, semantic labels, 44 px touch targets, zoom 200%, reduced motion and no color-only readiness.

### P0 — Listen Together / audio reliability

- **FR-13 Guest room:** anonymous create/join by URL/code. Login is optional and not a gate.
- **FR-14 Authority:** one playback authority and one server-authoritative room snapshot/queue revision. Existing WebSocket room/control plane remains the initial authority unless an evidence-based migration is required.
- **FR-15 Readiness barrier:** distinguish room-connected from source-ready. Host can start when eligible peers are ready or explicitly proceed with unready peers shown; one slow peer never blocks all others indefinitely.
- **FR-16 Scheduled audio start:** room-compatible media is prepared before start. For Web Audio buffers, schedule at a future shared server time using monotonic local audio clock conversion; select lead time from measured RTT/readiness within bounded min/max. Include track ID, queue revision, target time and offset in an idempotent command.
- **FR-17 Late join:** load latest snapshot, prepare current supported audio and seek to estimated current position; do not restart playback for all peers.
- **FR-18 P2P transport:** keep host-to-peer WebRTC as initial topology. Bound media chunk size, in-flight buffer and retransmission. Detect peer route (P2P/relay), connection timeout, readiness, dropped data and recovery. Avoid all-to-all media mesh for P0.
- **FR-19 Fallback:** try supported server relay when P2P cannot establish; report route and deadline. A timeout ends with actionable error or solo playback. No waiting spinner forever.
- **FR-20 Queue consistency:** mutations carry mutation ID and expected revision; dedupe retries; resnapshot on gaps/conflict; never resurrect removed entries from stale ACK.
- **FR-21 Sync telemetry:** measure intent-to-ACK, queue propagation, source-ready time, scheduled-vs-actual start estimate, RTT, reconnect and fallback. Local/aggregate data only; do not log track query/title, invite token, raw URL or audio.
- **FR-22 YouTube:** search/discovery may use configured authorized metadata source. No extraction or audio download. No video iframe inside room playback. A separately explicit, official solo embed can be considered only if product mode requires it and remains visually separate; default rebuild keeps room audio focused and avoids iframe startup in the room path.
- **FR-23 Error clarity:** distinguish unsupported source, provider disabled/quota, invalid URL, decode error, autoplay gesture, P2P timeout, relay unavailable and stale room. Preserve user work.

### P1

- Lyrics where a permitted reliable source exists; optional related-track radio with explicit consent; playlist share/import; account-backed library sync; moderation/host transfer; PWA enhancements.

### P2

- Equalizer/crossfade, offline caches, insights, profiles/social feed, native apps, multi-room output and acoustic calibration.

## 7. UI information architecture and state tables

### Main navigation

- **Home:** actual personal content and relevant recommendations only when grounded in user history or provider data.
- **Search:** search input, recent searches, source/capability results.
- **Library:** liked tracks, playlists, recent history and local uploads.
- **Room:** only when active; room status and shared queue are part of the player.

### Layout rules

- Large, legible song/artist and artwork; compact transport and source status.
- Sidebar on wide screens, bottom navigation on mobile. Queue opens as an adjacent panel/sheet.
- Player bar persists and opens Now Playing without losing scroll/query.
- Rock Blue accents indicate focus/selection sparingly. Surfaces stay monochrome; remove green, neon glow and gradient wash.
- Kuro is a visual reference for restraint, information density and player hierarchy, not a component/template to clone.

### Time-dependent UI state table

| State | Player and room must show | Available action / transition |
| --- | --- | --- |
| Empty | Empty player/queue and useful search/import action | Search, upload, leave |
| Searching | Query, progress, result count when known | Cancel, retry, clear |
| Resolving | Selected item, source and resolving status | Cancel, remove, open source |
| Preparing | Peer-level preparation state and aggregate readiness | Enable audio, retry peer, proceed with ready peers |
| Ready / scheduled | Ready peers and target start countdown/neutral scheduled state | Cancel schedule, adjust membership, host start |
| Playing | Confirmed player state, position, queue, host and route status | Pause, seek, next, queue, resync |
| Paused | Confirmed paused offset | Resume, seek, queue |
| Late peer | Current authoritative track and estimated position, peer is preparing independently | Retry/leave; does not block room |
| Reconnecting | Last snapshot marked stale, retrying route | Retry/leave; reconcile on snapshot |
| Cancelled | Pending operation removed, previous stable state remains | Start again |
| Reloaded | Restore local data; room state marked reconnecting until snapshot | Rejoin/resume/discard stale invite |
| Offline | Local library/controls that work offline remain usable; network actions labeled | Retry when online |
| Failed | Plain-language error, preserved track/query/queue and retryability | Retry, remove, solo, leave |

## 8. Frontend and system architecture

### Frontend stack decision

- **React + TypeScript + Vite** for screen composition, typed UI/domain boundary and fast local builds.
- **Tailwind CSS + shadcn/ui** for tokens and accessible code-owned primitives. Use the shadcn Vite installation path and components, rather than merely installing its CLI without migrating UI.
- **React Router** only if current navigation/state needs it after inspection; otherwise use a small typed screen router to avoid needless complexity.
- **Vitest + Testing Library** for component/state behavior; use existing tests and adapt build validation. Browser-level visual state coverage is required before claiming visual completeness.
- Keep Node server, WebSocket protocol, room manager, source adapter/server APIs, and audio/network modules as separate existing JavaScript modules initially. Add typed adapters around them; do not port timing-sensitive audio code during UI conversion without behavior tests and measured reason.

### Boundary map

1. **React UI:** renders typed app state and sends intents; no direct fetches, socket payloads or provider-specific logic in view components.
2. **App controller/adapters:** bridge existing `UIManager`/`app.js` responsibilities to React stores and typed intents. Migration should retire old DOM construction/listeners after screen parity; no duplicate owners of playback state.
3. **Player domain:** queue and playback state machine with idempotent actions, source readiness and user gesture state.
4. **Music sources:** search/metadata/resolve adapters with capability and structured failure; selected source only, bounded prefetch.
5. **Audio engine:** retain Web Audio schedule path; source readiness gates room play. Keep device volume local.
6. **Room control plane:** existing server/WebSocket is authoritative for room state, membership, queue revision and scheduled events. Reconnect starts from snapshot + revision.
7. **Room media plane:** bounded WebRTC host-to-peer media path with relay fallback. Control event can never wait for bulk media transfer to finish on the UI thread.
8. **Persistence:** IndexedDB/local storage for user-scoped local library/preferences; no login needed for core.

### Migration rules

- New frontend must be production-served through the existing application deployment contract (server static root and Vercel configuration inspected before changing paths).
- `npm run build` must compile frontend assets and perform existing API/server syntax/static validation.
- Preserve existing public endpoints, WebSocket message names and room links unless compatibility tests prove a versioned migration is necessary.
- Avoid two simultaneous UI implementations after cutover. Keep old files only while a controlled migration task needs them; remove obsolete UI via tested route replacement, not by hiding broken flows.
- Do not use mock or synthetic tracks as Home data. Synthetic audio remains available only as a clearly labeled development test fixture if retained at all.

## 9. Non-functional requirements

### Performance

- Keep initial shell usable while data loads; lazy-load non-primary dialogs/panels.
- Search requests debounce around 250 ms and abort stale requests; submit is immediate.
- Selected source resolves immediately; prefetch at most one next eligible item after current playback is stable.
- Chunk/audio relay has explicit backpressure and bounded memory.
- No iframe/API readiness wait in the shared audio-buffer room start path.

### Reliability

- Every async action has a timeout, cancellation/retry or terminal failure.
- Handle late, empty, duplicate and malformed events; reject stale revisions.
- Avoid unhandled promise rejections for user actions; user-facing errors map to typed causes.
- Peer disconnect, pause, leave and room cleanup are idempotent.

### Security/privacy

- Validate room IDs, capabilities, control permissions, URLs and payload sizes server-side.
- Invite code is capability-like and must not be logged.
- Protect URL fetches from SSRF, private addresses, redirect changes and unbounded bodies.
- Keep provider credentials server-side. No request identity rotation or access-control bypass.
- Telemetry stores durations/outcomes only, with clear local erase path.

### Accessibility

- WCAG 2.2 AA text/control contrast, semantic headings, keyboard operable controls, visible focus, live status announcements, reduced motion, 200% zoom, 44px touch size, safe areas, no overflow at 320px.

## 10. Delivery phases and exit gates

1. **P0 Contract and red tests:** document current state and reproduce root issues. Add failing tests for specific source/readiness/scheduling and queue contracts before fixes.
2. **Frontend foundation:** Vite/React/TypeScript/Tailwind/shadcn baseline, production server contract and a minimal real route; build and serve check.
3. **Music player:** Home/Search/Library/Now Playing/Queue migration, real data states, source status and mini-player. Pass component and existing regression suite.
4. **Room reliability:** explicit source eligibility/readiness, scheduled start contract, queue revisions, bounded P2P/relay failure and reconnect. Run 2/3/5 browser-device checks and report measured skew.
5. **Visual and access review:** dark/light, mobile/desktop, keyboard, zoom, reduced motion and actual browser states; fix all P0 gaps.
6. **Release:** production build, app/server smoke, deploy to the already configured Rync host only after the user-facing candidate is reviewable and existing authorization permits it; verify domain and rollback path.

## 11. Acceptance criteria

### Product/player

- Every primary tab shows its named content; Search is never a Listen Together screen.
- Landing and Home show actual provider/library/history data or a useful empty state; no generic fixed sample catalog. YouTube chart metadata is clearly labeled and never presented as Rync-playable audio.
- Search results can play/add only when source capability allows; item source is visible.
- Library mutations persist after reload on same browser profile; all primary actions work.
- Queue add/reorder/remove is immediate locally, converges by revision, and preserves intent through conflict/reconnect.
- Player controls remain reachable while browsing and on 320 px mobile viewport.

### Room/audio

- Guest joins by link with no login, sees authoritative snapshot, roster, queue revision and per-peer readiness.
- A room-compatible buffer is prepared before scheduling. All ready peers start against the announced future server timestamp; measured skew is recorded.
- A single late/unready peer cannot block all ready peers beyond the bounded readiness period.
- P2P timeout tries relay when configured; terminal state appears by the configured deadline.
- Reconnect restores snapshot before accepting mutation; no stale queue resurrection or duplicate queue item.
- Room does not use a YouTube iframe as if it were synchronized shared audio.

### Visual/access

- Dark/light monochrome design with restrained blue accent and no green/glow visual treatment.
- Real-browser pass covers Home/Search/Library/Now Playing/Queue/Room states: empty, loading, ready, playing, paused, reconnecting and error.
- No horizontal overflow at 320 px; 200% zoom controls stay reachable; keyboard path, focus, contrast, reduced motion and touch targets meet this PRD.

## 12. Risks and decisions

| Risk/decision | Treatment |
| --- | --- |
| Public YouTube API quota/provider availability | Separate metadata from playback; show disabled/quota state; keep source adapter replaceable |
| Official YouTube embed carries video and startup delay | Never use it in room sync; do not extract the audio track |
| Vite asset paths conflict with Node/Vercel build | Inspect `server/server.js`, `vercel.json`, existing scripts before altering output/static root |
| React migration duplicates old state/events | Establish one controller/store; migrate one route at a time, remove old DOM owner at cutover |
| Browser output latency varies (Bluetooth/background/mobile) | Measure separate cohorts; present sync quality as estimate |
| P2P network variability | Bounded readiness, route telemetry and relay/terminal path |
| Existing doc contradictions | This PRD supersedes visual and sync claims in older planning docs; obsolete unsupported extraction/sub-ms ideas must not be implemented |

## 13. Reference and supersession

### Implementation follow-up (2026-12-08)

Playlist “add tracks” candidates are drawn from liked tracks, listening history, and device-local tracks; duplicate source identities and tracks already in the selected playlist are excluded. Only tracks with a supported playable audio source are offered, so metadata-only YouTube results cannot be added as playable items. Add/remove failures are surfaced in the app feedback region. React library state now refreshes from classified library-change events (including completed history writes); unrelated player/queue state updates refresh only the player snapshot. The unconditional 8-second library polling interval is removed while playback-position refresh remains limited to active playback. Verification: full Vitest suite 486/486, TypeScript, production Vite build, project asset checks, and runtime copy pass. Browser visual/E2E verification remains pending while local servers are stopped.

Playlist selection now opens a focused detail view with an explicit return to the playlist collection. Filters and unrelated Library groups are hidden while a playlist is open; stale selection returns to overview, and sidebar shortcuts open the matching playlist. Verification for this follow-up: full Vitest 488/488, TypeScript, Vite build, project asset checks, Playwright test discovery, and runtime asset copy pass. E2E execution and visual placement remain unverified with servers stopped.

Search now merges matching playable user-library tracks (likes, history, local audio and playlists) with YouTube metadata discovery. Personal audio results appear before the provider responds, are deduplicated by source identity, and have Play/Queue actions; metadata-only YouTube results keep their external source link. Provider failure preserves local matches. A room guest gets visible guidance when attempting a device-only file, and room-local files cannot be queued without the upload/share flow. Unit coverage is green (3 focused tests); an E2E test delays the online provider and expects local results within 1.2 seconds. Full Vitest 492/492, typecheck, production build and static/runtime checks pass; E2E/browser visual run remains pending while servers are stopped.

Home For You also removes duplicate YouTube Data API results and interleaves artists after affinity ranking to avoid consecutive same-artist rows when alternatives exist. New listeners and genre filters retain source order while interleaving artists; Trending keeps provider order after deduplication. Regression coverage confirms the repeated artist sequence is varied without losing ranked preference. Genre chips use visible title/channel cues from the API's most-popular videos in YouTube's Music category, not inferred catalog metadata or a claim to YouTube Music's editorial charts.

- [Kuro](https://github.com/ayashiiiyo/kuro): visual reference for restrained monochrome player hierarchy and music-first focus. Rync must retain its own identity.
- [Metrolist](https://github.com/MetrolistGroup/Metrolist): reference for discovery/library breadth, adapted to Rync's browser-first product.
- [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference): official embed/player controls, not an audio-only delivery API.
- [YouTube Developer Policies](https://developers.google.com/youtube/terms/developer-policies/): source behavior and restrictions must be respected.
- [shadcn/ui Vite installation](https://ui.shadcn.com/docs/installation/vite): intended frontend component setup.

This PRD supersedes `docs/superpowers/specs/2026-11-09-rync-music-platform-prd.md` and implementation assumptions in `docs/superpowers/plans/2026-08-25-multi-device-audio-sync.md` and `docs/superpowers/plans/2026-08-23-synced-music-mesh.md` where they conflict. In particular, do not use YouTube extraction/proxy rotation, ultrasonic keep-alive, or universal sub-millisecond/zero-drift claims.
