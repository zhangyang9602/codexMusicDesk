# Online Search, Lyrics, and Playback Flow Design

**Date:** 2026-05-10

**Scope:** Extend the existing local music player into a hybrid local + NetEase-first online player that supports online song search, direct online playback, automatic public-lyrics fetching with retry, and correct queue completion behavior. This design does not include login, playlists, comments, or recommendation feeds.

## Goal

Upgrade the current player so it can:

- Search NetEase-related public song results without login
- Play online songs directly through the same playback engine used for local files
- Automatically fetch lyrics for the current track from public sources when local metadata does not contain lyrics
- Cache fetched lyrics locally and expose retry when lyric download fails
- Advance to the next track automatically when playback ends, but stop at the end of the queue instead of looping

## Non-Goals

- NetEase login or account sync
- User playlists, likes, comments, or daily recommendations
- Multi-source search aggregation
- Karaoke-style or word-level lyric highlighting
- Background lyric prefetch for the full queue
- Intelligent recommendation ranking across local and online libraries

## Current State

The app already supports:

- Local library scanning and metadata extraction in [library.js](/C:/Users/zys/Desktop/codexMusicDesk/electron/main/library.js)
- Unified playback state in [player.js](/C:/Users/zys/Desktop/codexMusicDesk/electron/main/player.js)
- Renderer-side playback UI and audio engine in [audioEngine.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/services/audioEngine.js)
- A queue model that can hold track records and switch between queue positions

The current gaps are:

- No online search flow
- No online playback URL resolution
- No public lyric download flow when embedded lyrics are missing
- No lyric retry interaction
- Playback completion behavior is not yet explicitly designed around queue-end stop semantics

## Requirements

### Functional Requirements

1. Support NetEase-first online song search without requiring login.

2. Normalize online search results into the same general track shape used by local tracks.

3. Allow users to:
   - play an online result immediately
   - add an online result into the active queue
   - switch from local queue items to online queue items through the same playback surface

4. Resolve an online stream URL on demand before playing an online track.

5. Fetch lyrics for the current track using public lyric sources when:
   - embedded local lyrics are absent
   - cached lyrics are absent
   - online track payload does not already contain lyrics

6. Cache downloaded lyrics locally for reuse.

7. When lyric download fails:
   - show a visible failure state
   - show a retry button
   - avoid interrupting playback

8. When the current track ends:
   - advance automatically if another queue item exists
   - stop playback if the ended item is the final queue item
   - do not loop to the first item

9. Keep one shared playback engine for both local and online tracks.

### Operational Requirements

- Online capability failures must not break local playback.
- Search and lyric fetch failures must surface as UI states rather than uncaught exceptions.
- Stream URL resolution should avoid unnecessary repeated requests during a short session.
- The design must fit the current Electron main/preload/renderer split.

## Architecture

The implementation will be split into four focused modules.

### 1. `online music adapter`

Responsibilities:

- Search NetEase-related public song results
- Resolve online playback URLs
- Fetch online metadata fields useful for playback UI
- Map external payloads into the app's normalized online track model

This module does not own playback state or renderer presentation.

### 2. `lyrics service`

Responsibilities:

- Read existing lyrics from the current track payload
- Load cached lyrics from local persistence
- Request lyrics from public lyric sources when needed
- Persist downloaded lyrics into cache
- Return status values such as `ready`, `missing`, `loading`, and `failed`

This module does not control audio playback.

### 3. `player state controller`

Responsibilities:

- Maintain one queue for local and online tracks
- Track the current index, current track, source type, and playback lifecycle
- Advance to the next track on completion when possible
- Stop at the final queue item
- Expose deterministic state transitions for renderer consumers

This module does not fetch search results directly.

### 4. `renderer interaction layer`

Responsibilities:

- Render local and online track lists
- Trigger online search requests
- Start playback for local or online items
- Display lyric content, lyric failure state, and retry action
- Show recent playback and queue state

This layer should remain thin and delegate data work to the store and services.

## Data Model

### `TrackRecord`

This remains the shared playable unit. The first implementation should ensure both local and online tracks can fit into the same broad shape.

Fields:

- `id`
- `sourceType`
- `source`
- `title`
- `artist`
- `album`
- `duration`
- `coverArtPath`
- `coverArtUrl`
- `lyrics`
- `lyricsStatus`
- `lyricsError`
- `path`
- `streamUrl`
- `streamUrlExpiresAt`

Local tracks primarily use `path`. Online tracks primarily use `streamUrl`.

### `LyricRecord`

Represents one cached lyric payload.

Fields:

- `id`
- `trackKey`
- `source`
- `content`
- `fetchedAt`
- `status`
- `errorMessage`

### `OnlineSearchResult`

Represents a raw searchable result before it is promoted into a queue item.

Fields:

- `id`
- `title`
- `artist`
- `album`
- `duration`
- `cover`
- `sourceType`

## Unified Playback Model

The player will not branch into separate local and online playback engines.

### Queue Rules

- One queue holds both local and online tracks.
- Queue items are normalized before entering the player controller.
- Clicking a queue item in the playback page always switches to that index and starts playback.

### Start Playback

- Local item:
  - queue is loaded
  - current index is selected
  - audio engine resolves `path` into a `file://` URL

- Online item:
  - queue is loaded or appended
  - current index is selected
  - online adapter resolves `streamUrl`
  - audio engine loads the resolved `streamUrl`

### Track Completion

When the current track ends:

1. If another queue item exists, move to the next index.
2. Mark the next item as current.
3. Start playback automatically.

If the ended track is the final queue item:

1. Keep the queue intact.
2. Keep the last track selected.
3. Set `isPlaying` to `false`.
4. Do not wrap to index `0`.

### Manual Next/Previous

- `next`:
  - move to the next track if available
  - stop if already at the final item

- `prev`:
  - move to the previous track if available
  - stay at the first item if already at index `0`

## Online Search Flow

### Search Request

1. Renderer sends a search keyword to the online adapter through IPC.
2. Main process queries the NetEase-first public capability.
3. Results are normalized and returned to the renderer.

### Search Result Actions

Each search result supports:

- `play now`
- `add to queue`

`play now` may either replace the active online search queue or append into the existing mixed queue depending on UI choice, but the first implementation should keep behavior explicit and deterministic.

Recommended first implementation:

- Search results create a queue from the current visible result list when the user presses play on one item.

## Stream URL Resolution

### Resolution Strategy

For online tracks:

1. Check whether a valid `streamUrl` already exists in memory.
2. If not, request a fresh URL from the online adapter.
3. Store the returned URL on the track record for short-term reuse.
4. Pass the resolved URL to the shared audio engine.

### Failure Handling

If stream URL resolution fails:

- do not stop an already playing previous track
- do not clear the queue
- set a visible error state for the selected online track
- show a message such as `当前歌曲暂不可播放`

## Lyrics Flow

### Source Priority

Lyrics should be resolved using this order:

1. embedded or existing track lyrics
2. cached lyrics on disk
3. public lyric request

### Current Track Change

When the current track changes:

1. Clear the previous transient lyric status.
2. Check whether the track already carries lyrics.
3. If yes, display them immediately.
4. Otherwise check the lyric cache.
5. If cache misses, request lyrics from the lyric service.

### Lyric Download Failure

If lyric fetch fails:

- set `lyricsStatus = failed`
- show `暂无歌词`
- show a retry button
- preserve the failure reason for internal diagnostics and optional UI messaging

### Retry

Retry should:

- re-run only the lyric fetch path for the current track
- leave playback uninterrupted
- replace failure state with loading state until completion

### First Version Presentation

The first implementation shows plain text lyrics only.

Not included in the first version:

- LRC time parsing
- auto-scroll syncing
- per-line or per-word highlighting

## Caching Strategy

### Search Cache

- in-memory only
- short lifetime
- keyed by keyword

### Stream URL Cache

- in-memory only
- short lifetime
- keyed by track id

### Lyric Cache

- persisted to disk
- keyed by a stable track identity such as `sourceType + source track id`
- fallback key can use normalized `title + artist` if source id is absent

The first implementation can use JSON persistence similar to existing library caches.

## Renderer Interaction Model

### Home Page

- Continue to show recent playback items.
- Include both local and online tracks in recent playback.

### Discover or Search Page

- Accept a keyword
- Display online results
- Allow `play` and `add to queue`

### Playback Page

- Queue items are clickable and playable
- Current track shows source-agnostic playback state
- Lyrics panel shows:
  - loading state
  - lyric text
  - failed state with retry

### Global Player Bar

- Remains the unified control bar
- Does not visually fork into separate local and online controllers

## Error Handling

- Search failure:
  - show `搜索失败，请稍后重试`
  - preserve prior UI state where possible

- Stream URL failure:
  - show `当前歌曲暂不可播放`
  - preserve queue

- Lyric failure:
  - show `暂无歌词`
  - expose retry button

- Queue completion at final item:
  - stop cleanly
  - do not emit spurious next-track errors

- Public endpoint instability:
  - fail gracefully
  - keep local playback unaffected

## Testing Strategy

### Main Process / Service Tests

- online search result normalization
- online stream URL success and failure handling
- lyric fetch success, cache hit, cache miss, and failure
- queue completion behavior at middle and final items

### Renderer / Store Tests

- click online result starts playback
- click queue item switches to the selected track
- recent playback stores both local and online entries
- lyric failure renders retry state
- retry action triggers another lyric request

### Regression Priorities

Do not regress:

- local playback
- IPC-safe queue serialization
- stable file URL generation
- duplicate audio load prevention

## Implementation Order

1. Stabilize the player controller end-of-queue semantics.
2. Add a NetEase-first online adapter for search and stream URL resolution.
3. Add renderer search UI and queue integration for online tracks.
4. Add lyric service with disk cache and retry state.
5. Update playback UI to show lyric loading, failure, and retry.
6. Add tests for online playback, lyric fetch, and queue completion.

## Risks and Decisions

- Public NetEase-related capabilities may be unstable or rate-limited, so failures must remain recoverable.
- Search and lyric matching without login may be less accurate than authenticated platform APIs.
- A single shared queue is the correct tradeoff for a coherent first version, even if mixed local/online edge cases need careful testing.
- Plain-text lyric display is intentional scope control for the first version.

## Decision Summary

- Use NetEase-first public search and playback capabilities without login
- Keep one shared queue and one shared audio engine for local and online tracks
- Fetch lyrics automatically using `embedded -> cache -> public source`
- Show retry when lyric download fails
- Stop playback at the end of the queue instead of looping
