# Rync Player & Listen Together Rebuild — Execution Plan

- **Goal:** Replace the legacy frontend with a polished, content-led React music player and fix shared-audio readiness/scheduling/queue behavior based on the current server/WebRTC/audio architecture.
- **Architecture:** React UI → typed frontend adapters/controller → existing source/player/room services. Server/WebSocket remains authoritative for room snapshots and queue revisions. WebRTC host-to-peer media remains the preferred room path, bounded relay is fallback. YouTube metadata is discovery only; no extracted audio or iframe pretending to be room-synced media.
- **Frontend stack:** React, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix primitives); Vitest + Testing Library. Keep existing Node application and timing-sensitive modules JavaScript until measured evidence justifies porting.
- **Requirements:** [`2026-12-07-rync-rebuild-prd.md`](../specs/2026-12-07-rync-rebuild-prd.md)
- **Machine requirements/sequence:** [`2026-12-07-rync-requirements-plan.json`](../specs/2026-12-07-rync-requirements-plan.json)
- **Branch:** `feat/rync-music-player` (already has user changes; preserve them and reconcile intentionally).

## Guardrails

- Do not reset, force-push, or discard existing working changes.
- Read each edited file and search usages before changing/removing it.
- Every bug fix starts with evidence and a failing regression test. Do not weaken tests to pass.
- Stage changes by file. Keep commits reviewable.
- Do not expose provider secrets. Never scrape/extract YouTube audio or rotate identity/proxies to evade restrictions.
- Do not describe browser sync as zero drift/sub-millisecond. Publish measured device/network/output cohort.
- UI and audio timing require real-browser verification. Green tests alone do not prove sync or visual behavior.
- Existing older PRD/plans are superseded only for conflicting decisions; preserve historical files and add a clear supersession banner rather than silently deleting history.

## Task 0 — Baseline, compatibility map and red tests

**Inspect before edits:** `server/server.js`, `vercel.json`, `scripts/build.js`, `package.json`/lockfile, `public/index.html`, server static serving, room protocol, `AudioEngine`, `ClockSync`, `CloudMesh`, YouTube playback path, current tests, current working diff. Record current commands and baseline failures. Check all usages before changing any event/message/method.

1. Reproduce a YouTube shared-room start and an audio-buffer shared-room start. Capture timestamps/events from queue intent → room ACK → source readiness → scheduled start → actual start. Do not infer cause beyond the evidence.
2. Add/adjust regression tests that first fail for the observed defect, such as:
   - a room-compatible source is not scheduled until `READY`/buffer available;
   - unsupported YouTube source is rejected for room audio and never waits on iframe readiness;
   - a late peer does not delay peers already ready;
   - duplicate queue mutation ID produces one entry;
   - stale revision triggers snapshot rather than resurrecting deleted item;
   - terminal P2P+relay failure appears within configured deadline.
3. Capture the legacy UI's intended functionality in behavior tests only; no old design screenshot is the target.
4. Check existing uncommitted changes carefully. Retain equivalent improvements or port them deliberately; do not overwrite user edits.

**Verify:** baseline tests output read; new red tests fail for intended assertions; no unrelated test suite weakening.

## Task 1 — Frontend build/serve foundation

**Inspect:** production route/asset rules and current Vercel/homeserver deployment. Choose Vite output that does not collide with API/server files (prefer a dedicated build directory and an explicit static mapping only if existing serving permits it).

1. Add React, React DOM, TypeScript, Vite, Tailwind, shadcn tooling/primitives, Testing Library and compatible type packages. Use one package manager/lockfile already in repo (`npm` package-lock).
2. Configure TS strictness for new frontend while keeping existing Node JS build checks.
3. Establish `src/` or chosen frontend source root, `vite.config.ts`, Tailwind/PostCSS config, path aliases, `components.json`, CSS variables and entry HTML.
4. Configure `npm run build` to build React assets and retain existing server/API syntax and local-asset validation. Configure dev script without breaking `npm run start` server contract.
5. Implement a minimal route shell and a smoke test for production static serving from the current Node/Vercel entry. Do not switch domain deployment until this passes.

**Verify:** fresh install from lockfile, frontend typecheck, frontend test, full existing Vitest suite, build, start production server and request root + JS/CSS chunk + representative API route.

## Task 2 — Typed domain adapters and single state owner

**Inspect:** `public/js/app.js`, `UIManager`, `SocketClient`, `AudioEngine`, `MusicSourceManager`, `CloudMesh`; inventory event names and public methods used by all callers.

1. Define frontend-facing types for `Track`, `SourceCapability`, `PlayerSnapshot`, `QueueItem`, `RoomSnapshot`, `PeerStatus`, `PlaybackReadiness`, and `AppError`.
2. Add adapters around the existing JS APIs (typed declaration files or narrow wrappers). Avoid changing time-sensitive Web Audio behavior in this task.
3. Introduce one controller/store as the only React-facing owner of visible player/queue/room state. Normalize event handling and cleanup subscriptions on unmount.
4. Add tests for loading snapshot, duplicate events, stale room revisions, offline, and restore/reconnect states.
5. Ensure request cancellation/unmount does not update removed views and event listeners do not multiply after navigation.

**Verify:** adapter contract tests plus current room/queue/player suite. Confirm one event leads to one state transition.

## Task 3 — Design system and app shell

1. Configure ink/paper monochrome themes and restrained Rock Blue/Venice Blue tokens; explicitly remove green/glow/gradient treatments from active screens.
2. Add only needed shadcn/ui primitives (Button, Input, Tabs/Nav, Sheet/Dialog, DropdownMenu, Tooltip, Toast/Alert, Skeleton) in project source.
3. Build responsive sidebar/mobile navigation and persistent mini-player with safe-area behavior.
4. Add dark/light switching, reduced-motion, focus ring, status semantics and typography scale.
5. Use real audio artwork/data; avoid generic card boilerplate and fake stat blocks.

**Tests first:** component tests for navigation and mini-player action mapping; theme/accessibility assertions.  
**Verify:** keyboard only, 320 px, 390 px, tablet, 1280 px, 1920 px, 200% zoom, reduced motion and browser screenshots.

## Task 4 — Home, Search and source capability

1. Build Home from actual local history, likes, playlists and configured provider results. Empty state is intentional and useful.
2. Build Search as its own route/screen; no room dashboard content. Add debounce, abort, recent-query persistence, loading/results/empty/offline/rate-limit/provider-error states.
3. Create provider adapter response mapping with `solo`, `room-audio`, `metadata-only`, `unsupported` capability. Use actual provider policy/config state; no false playable label.
4. Preserve search query/results through transient errors and navigation.
5. Keep YouTube result metadata discoverable, visibly mark that it is not room-compatible audio, and do not mount/load an iframe from room actions.

**Tests first:** Search tab has search content; stale request cannot replace newer results; unsupported source cannot call room scheduling; Home uses empty state when no user data.  
**Verify:** mocked provider tests, real configured provider if credentials are available without exposing them, browser search flows and tab switching.

## Task 5 — Library, queue and Now Playing

1. Implement local persistence for likes/playlists/recent history with schema versioning and malformed/empty storage recovery.
2. Build playlist CRUD/order, liked, recent and upload entry points supported by existing code.
3. Build Now Playing and Queue with current/upcoming distinction, optimistic add/reorder/remove, mutation state, undo, and keyboard movement buttons.
4. Add concurrency reconciliation against authoritative room revision; rejected mutations remain visible/actionable.
5. Implement mini/full player consistency and accurate buffering/playing/paused states.

**Tests first:** persistence reload, malformed storage, queue empty, repeated tap, concurrent add, stale remove/reorder, undo, keyboard reorder.  
**Verify:** browser route navigation, reload, local storage reset and touch/pointer/keyboard operations.

## Task 6 — Room readiness and audio synchronization diagnosis/fix

**Inspect exact current contracts before modifying:** `SCHEDULE_PLAY`, `PLAYBACK_SCHEDULED`, readiness events, CloudMesh preparation/readiness, WebRTC data channel/relay buffers, ClockSync time conversion, AudioEngine schedule callbacks.

1. Add an observable readiness contract keyed by `{trackId, queueRevision, peerId}` with allowed transitions and timeout. Ignore stale readiness for older selection/revision.
2. Make host start create one immutable schedule command with unique command ID and server target time. Derive bounded lead from measured RTT and readiness, with a sensible floor for device scheduling; server validates authority/revision and broadcasts one timestamp.
3. Schedule eligible Web Audio buffer only after buffer is ready; use `AudioContext.currentTime` mapping for precise local scheduling, not `Date.now()` timer as the actual audio start mechanism.
4. Keep YouTube iframe bootstrap entirely outside the shared audio-ready path. Mark as unsupported room source; never extract its audio. Solo provider UX (if retained) must be explicit and separate.
5. Make late peers join at the current calculated offset without forcing a room restart. Show autoplay unlock as peer-specific readiness.
6. Make room queue mutations idempotent by mutation ID and expected revision; resnapshot on revision gap and deduplicate ACK/broadcast.
7. Set bounded P2P setup and media transfer deadlines; if allowed, switch to relay while preserving current queue/revision; otherwise terminal error and retain solo playback. Bound queue/chunk memory and clean timers/tracks on leave.
8. Add diagnostics for intent/ACK/preparation/target/actual start/RTT/route/outcome using non-content data only.

**Tests first:** all contracts in Task 0 must be red before production implementation and green after. Include fake clock; do not assert sub-ms precision for real hardware.  
**Verify:** `2, 3, 5` browser/device tests, at least 20 starts per same-Wi-Fi matrix cell; collect p50/p95/max, P2P-vs-relay outcomes, late join and reconnect. Bluetooth/mobile background separate. If target misses, diagnose and report rather than loosening target silently.

## Task 7 — Visual, responsive and accessibility pass

1. Check every primary view and every state table state: empty, loading, ready, playing, paused, scheduled, reconnecting, offline, failed, cancelled, reload.
2. Fix visual hierarchy: music metadata/artwork and transport first; remove decorative frames, excess borders, glows and generic text forms.
3. Verify tap targets, focus, screen reader labels/announcements, theme contrast, 320 px overflow, 200% zoom, safe area and reduced motion.
4. Verify no duplicate UI owners or hidden legacy tabs remain. Remove obsolete DOM app code only after searches/tests prove no active consumers. Preserve underlying server/audio modules.
5. Retain/port useful changes from the currently uncommitted CSS/index/UIManager/Visualizer/test edits. Resolve existing targeted failures by fixing the intended assertion/implementation, not weakening coverage.

**Verify:** use a real browser against the production build and record screenshots or a state-by-state checklist. Automated tests are supporting evidence only.

## Task 8 — Release and deployment

1. Run full existing + new test suites, typecheck, build and production smoke. Review diff and secrets/config exposure.
2. Run pre-mortem: (a) old invite links/protocol compatibility; (b) old local library schema/content; (c) provider failure or stale cached metadata; (d) slow/disconnected peer; (e) Vercel and homeserver serving different builds. Add rollback plan.
3. Confirm homeserver update method and ensure deployment artifact includes assets/API paths. Preserve current deployment config until artifact smoke succeeds.
4. Deploy through the already authorized release path, verify `rync.zafir.my.id` assets and key routes, and verify rollback is possible. Do not claim success from localhost alone.
5. Update release notes/docs and append to `STATE.md` if present (none found at planning time); include date, rationale, commit hash and new operational lessons.

## Risks / stop conditions

- If product asks to stream YouTube audio without a permitted provider method, stop that source work and keep a metadata-only/official-link state; do not build an extractor.
- If Vite conflicts with hosting, keep Node/API deployment stable and adapt output/static mapping with a production smoke before cutover.
- If two focused fixes fail to reproduce/change measured timing, stop and report the observed trace rather than adding another timer or retry loop blindly.
- If actual browser sync misses the target, preserve honest status and measured data; do not claim the PRD target passed without the required sample.

## Incremental follow-up — playlist source candidates (2026-12-08)

Playlist add flow draws from favorites, history, and local files, deduplicates by source identity, excludes current playlist items, and filters to playable tracks. Add/remove operations report failures through the app feedback region. Focused Vitest (162), TypeScript, Vite production build, and `git diff --check` pass. Browser E2E remains unrun while the user-requested server shutdown is in effect.

## Implementation status — 2026-12-08

**Implemented locally; verification is scoped below:** React 19 + TypeScript + Vite + Tailwind 4 + project-owned shadcn/Radix components now serve as the active UI; the legacy UI shell is hidden and used only to call existing player/room/audio services. Home uses actual local data and official chart results, ranks For You from recognized artists in likes/history, retains source order in Trending, and offers heuristic category filters, with no seeded sample songs. Search includes one-tap local recent queries with clear; Library, playlist CRUD, transport, repeat/shuffle, expanded Now Playing, queue clear/undo, guest consent, room create/join, local upload and per-device readiness are exposed in the new screens. Home shelf actions navigate to matching library collections. YouTube stays metadata-only and no iframe/video player is mounted. Queue item removal now supports undo at the original position; room add shows a pending state until the queue mutation is acknowledged. React subscribes to state changes instead of polling while idle, with playback progress refresh at 500 ms only during playback. Room queue reordering now awaits server acknowledgement and keeps controls disabled while saving. A typed `PlayerController` now owns React-facing snapshot/subscription access plus transport, navigation, queue mutation/acknowledgement, and room command interfaces; `PlayerSnapshot` feeds React through `useSyncExternalStore`. All React-facing queue, room, library, discovery and audio-source calls now pass through this controller. It still delegates authoritative state and side effects to legacy `UIManager`/`AudioEngine`/`CloudMesh`; capability/readiness is not yet a fully typed state model. Decorative gradients, green accents and fake landing peer statuses were removed.

**Synchronization change:** decoded audio readiness gates room scheduling. A host proceeds once its selected track is decoded; peers get a 200 ms readiness window, while host readiness times out at 3 s. The scheduled lead uses `clamp(2 × measured clock RTT + 500 ms, 800 ms, 3000 ms)`; room server accepts proposed targets 200–5000 ms ahead and falls back to 800 ms when a target is invalid/expired. The queue path has regression coverage for readiness ordering and server target acceptance.

**Local verification (2026-12-08):** Full Vitest suite passes 469/469 across 28 files. Full Playwright passes 28/28 across Chromium desktop and Pixel 7, including Home discovery retry/category filters, readable playback slider values, eyebrow text decoration, guest navigation, local upload, queue, playlist CRUD and responsive 320–1920 px layouts. Browser reproduction showed uploaded audio duplicated across the Library's local-files and recent-history sections; local tracks are now excluded from the recent-history group while remaining playable in both Home and Library. Browser computed-style inspection confirmed `.overline` collided with Tailwind's built-in text-decoration utility; the Rync label class is now `.eyebrow`, with no text-decoration line at desktop/mobile widths. TypeScript, production Vite build, project build checks (45 JavaScript files, 6 local assets), requirements JSON parse, and `git diff --check` pass. Rync's systemd service remains stopped; the temporary E2E server exits after its run.

**External prerequisites / release gates:** `YOUTUBE_DATA_API_KEY` is configured in the local Rync service environment file, but this session did not call YouTube endpoints or verify chart results. The standalone e2e server does not inherit systemd service environment. The 2–5 device same-Wi-Fi audio-skew matrix (20 starts/cell), Bluetooth/background cohorts, production domain check, deployment and rollback are not verified here. Do not describe sync as delay-free or deploy based on localhost evidence.

**Incremental UI follow-up (2026-12-08):** Playlist tiles in Home and Library now use up to four distinct artwork URLs from the playlist's actual tracks; empty playlists retain a neutral icon state. `getPlaylistArtwork` skips missing/duplicate covers and caps output. Room peer readiness now retains its reported `readinessTrackId`; a `READY`/`FAILED` state for another track is shown as `PREPARING`, and the ready count uses the same current-track check. Regression tests cover both behaviors. Verification: full Vitest suite 473/473, TypeScript, Vite production build, existing build checks and runtime asset copy pass. No browser visual run was performed for this follow-up because the user requested all local web servers remain stopped; visual placement remains to verify in a later browser session.

**Upload feedback follow-up (2026-12-08):** `UIManager.handleAudioFiles` now returns one success/error result per file while continuing through the selection. The React adapter exposes these outcomes; the active UI announces complete and partial results globally, catches context/setup errors, and resets the file input so the same selection can be retried. Verification after this change: upload/feedback suites 140/140, TypeScript, Vite production build, project build checks and runtime asset copy pass. Full suite was not rerun after this follow-up, and browser feedback placement remains unverified while web servers are intentionally stopped.

**Playback feedback follow-up (2026-12-08):** Playback, track navigation, favorites, and room queue playback now surface failures through the app-wide feedback region rather than the room-only message area. Guest queue-play distinguishes accepted/rejected control requests; host actions distinguish readiness failure from an accepted start. Verification after this change: focused UI/feedback suites 142/142, TypeScript, Vite production build, project build checks and runtime asset copy pass. No browser visual/state run was done because the user asked to keep web servers stopped.

**Invite sharing follow-up (2026-12-08):** Room invites now validate a four-character code and preserve the current path/hash. Clipboard denial opens an accessible dialog with a selectable URL, retry-copy action, and native share option where supported. Added unit coverage for URL construction and an E2E assertion for the clipboard-denied path. Unit tests 4/4, TypeScript, Vite production build, project build checks and runtime asset copy pass; browser E2E remains unrun per the request to keep servers stopped.

**Upload scope follow-up (2026-12-08):** Import results now distinguish saved-on-device, device-only-in-room, shared-to-room, and saved-but-follow-up-failed states. Guest imports in an active room remain in the local library without being pushed into the hidden solo queue; host room imports no longer also mutate that solo queue. Failed playback/share after a successful local save is reported as partial completion. Upload/runtime and feedback tests 143/143, TypeScript, Vite production build, project build checks and runtime asset copy pass. Browser E2E was not run.

**State subscription follow-up (2026-12-08):** Removed the unconditional 8-second library hydration interval. Library mutations in the React controller now notify subscribers after successful persistence, audio imports notify after any file was saved, and track changes notify when `updateTrackUI` updates the current track/history. The 500 ms snapshot refresh remains active only during playback for the seek position. Regression test first failed with 0 notifications for 7 mutations, then passed after the controller event was added. Full Vitest suite 486/486, TypeScript, Vite build, project JavaScript/asset checks, runtime copy, and `git diff --check` pass. Browser/E2E and cross-device timing remain unverified with servers stopped.

**Library event classification follow-up (2026-12-08):** State notifications now distinguish `player` from `library`. React re-reads IndexedDB only for library changes, including successful recent-history writes; queue and transport state updates refresh only the player snapshot. This prevents unrelated queue events from triggering library reads after polling removal. Regression coverage verifies event type and unsubscribe behavior. Full Vitest 486/486, TypeScript, Vite build, project asset checks, runtime copy and diff check pass. Browser/E2E still pending while servers remain stopped.

**Playlist detail navigation follow-up (2026-12-08):** Selecting a playlist now switches Library into a focused detail view; collection filters, other groups and playlist grid are hidden until the user returns with “Playlists”. Stale playlist selection resolves safely to the overview, and sidebar playlist shortcuts open their selected playlist directly. Added selector unit tests and E2E assertions for focus/back navigation. Full Vitest 488/488, TypeScript, production Vite build, project JS/asset checks, runtime copy, Playwright test discovery (28 tests) and diff check pass. E2E execution and visual browser review remain unrun while web servers are stopped.

**Unified Search follow-up (2026-12-08):** Search now returns matching playable tracks from likes, history, device files and playlists immediately, before waiting for YouTube metadata; results are deduplicated by source identity. Local results have Play and Queue actions, while YouTube results remain metadata links. If online discovery fails, local matches remain usable with a retry notice. Device-only files in a room produce explicit host-sharing guidance instead of hidden-shell feedback; queueing room-local files is rejected and points to the room upload action. Added unit coverage for matching, source precedence/deduplication, and exclusion of personal metadata-only tracks, plus E2E coverage that delays YouTube search and expects local playback results within 1.2 seconds. Full Vitest 492/492, TypeScript, Vite production build, project asset checks, runtime copy, Playwright test discovery (30 tests) and diff check pass. E2E execution and UI visual review remain unverified while servers stay stopped.

**Home feed variety follow-up (2026-12-08):** For You now removes duplicate chart entries by ID and title/artist, ranks known favorite/recent artists, then interleaves distinct artists while preserving chart order within that ranking. New listeners and genre filters also get artist interleaving; Trending retains source order after duplicate removal. A regression test first showed the previous feed repeated one artist and duplicate title (`liked-1`, `liked-2`, `liked-1-copy` before other artists), then passed with the new ordering (`liked-1`, `other-1`, `liked-2`, `other-2`). Provider categories remain based on official Indonesia Music chart results and title/channel cues; no synthetic songs or genre claims are added.


**Queue accessibility follow-up (2026-12-08):** Replaced the custom queue overlay with the existing Radix dialog primitive while preserving its right-side full-height drawer presentation. Queue now has dialog semantics, a screen-reader description, Escape dismissal, and managed modal focus. Playwright assertions cover dialog role and Escape dismissal. TypeScript, all 492 Vitest tests, Vite production build, Playwright discovery (30 scenarios), `git diff --check`, and server-off checks pass; browser E2E and visual focus review remain unrun because they start a server.


**Source capability contract follow-up (2026-12-08):** Added a typed shared classifier for `solo`, `room-audio`, `metadata-only`, and `unsupported`. Search result ordering and UI play gates now use the same rules: YouTube watch links stay metadata, local files stay device-only, playable audio URLs are room-capable, and unresolved tracks are rejected. Regression test was run red before adding the module, then its six focused cases passed. Capability is not yet propagated into canonical server queue/readiness snapshots; cross-device source eligibility remains open.


**Home empty-state follow-up (2026-12-08):** Fixed the fresh-account Home contradiction where “Your library starts here” appeared below real chart results. The local-library prompt now appears only when both the personal library is empty and provider discovery is empty or unavailable; loading and ready chart states keep content in focus. Regression test was run red before implementation; Home empty-state tests pass, and desktop/mobile E2E assertions now cover initial chart success plus retry recovery. Full Vitest suite 497/497, TypeScript, production build and static asset checks pass. Browser E2E remains unrun to keep local servers stopped.


**Theme token follow-up (2026-12-08):** Named the active frontend's dark/light accent tokens `--rock-blue` and `--venice-blue`; existing component aliases now resolve through those semantic brand tokens. Kept existing contrast-tested values and confirmed the active frontend has no green color tokens or green glow shadows. Palette regression test first failed on missing named tokens and now passes.


**Library first-use follow-up (2026-12-08):** Fresh Library no longer stacks the empty playlist section and generic empty prompt. All shows one useful start state with local import and Search actions; Liked and Audio files have specific copy/actions; Playlists retains its create affordance and empty guidance. Added state resolver regression tests and desktop/mobile Playwright coverage.


**Search metadata affordance follow-up (2026-12-08):** YouTube metadata results now expose only their metadata badge and source link; Play, Queue, and Like actions remain on playable personal audio results. This prevents metadata-only search results from being saved as though they were playable tracks. Added desktop/mobile browser coverage for the metadata row.


**Text contrast follow-up (2026-12-08):** Automated WCAG AA contrast checks for normal text tokens in dark and light frontend themes found light-mode muted text at 4.20:1. Darkened the light `--muted` token from `#71767c` to `#6b7076`; all foreground, secondary, muted, and quiet text tokens now measure at least 4.5:1 against each theme canvas. Test first failed with the 4.20:1 evidence, then passed after the token adjustment. The 200% zoom and full rendered browser matrix remain unverified.


**Accessibility browser coverage follow-up (2026-12-08):** Extended the Queue dialog E2E to assert focus starts inside the dialog and remains trapped through eight Tab presses before Escape closes it. Added a 640 CSS-pixel viewport to the responsive overflow matrix as the 200%-zoom equivalent of a 1280 CSS-pixel viewport. These browser checks are registered but not executed to keep the local server stopped; actual browser zoom remains unverified.


**Room queue source capability follow-up (2026-12-08):** Current and queued tracks in `PlayerSnapshot` now carry a typed capability computed with solo vs room context. A room-authoritative local-file queue item is eligible for room audio, while YouTube remains metadata-only and unknown sources are unsupported. The Queue UI consequently enables a valid shared local-file item; opening a device-only library file during a room now directs the host to share it through the room upload flow instead of starting unsynchronized solo audio. New source/snapshot regressions were first run red (2 failures), then pass. Per-peer readiness remains a separate state and browser room E2E remains pending.


**Home chart affordance follow-up (2026-12-08):** Removed the play-shaped numbered overlay from YouTube chart artwork; chart covers and titles remain explicit external source links, marked `YOUTUBE · METADATA`, with accessible text that explains the link opens YouTube. Added E2E assertions that chart cards have no play overlay and retain an explicit metadata label/source link. Browser run remains off while the local server is stopped.
