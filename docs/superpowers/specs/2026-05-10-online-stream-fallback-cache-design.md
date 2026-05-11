# Online Stream Fallback and Cache Design

**Date:** 2026-05-10

**Scope:** Improve NetEase-first online playback reliability by adding multi-endpoint stream URL fallback, persistent stream URL caching, and one automatic refresh attempt when a cached or fresh URL fails. This design does not add cross-platform audio sources or login.

## Goal

Increase the playable success rate of online songs by:

- resolving stream URLs through multiple NetEase-related public endpoints
- caching successful stream URLs on disk for reuse across app restarts
- automatically retrying stream resolution once when a cached URL fails
- surfacing a stable user-facing playback error only after refresh also fails

## Non-Goals

- Cross-platform audio source fallback
- Dynamic endpoint ranking by historical success rate
- Login-based playback
- Cache management UI
- Background cache warming

## Current State

The app already supports:

- NetEase-first online search in [netease-client.js](/C:/Users/zys/Desktop/codexMusicDesk/electron/main/online/netease-client.js)
- Shared player state for local and online tracks in [playerStore.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/stores/playerStore.js)
- User-facing playback error handling when online playback fails

Current gaps:

- Stream URL resolution depends on unstable public endpoints
- Successful stream URLs are not persisted for later sessions
- Cached URL invalidation and retry are not modeled explicitly

## Requirements

### Functional Requirements

1. Resolve online stream URLs by trying multiple NetEase-related public endpoints in order.
2. Persist successful stream URLs on disk.
3. Reuse cached stream URLs across app restarts.
4. Treat cached URLs as valid until an actual playback failure proves otherwise.
5. When a cached URL fails at playback time, automatically request a fresh URL once.
6. If refresh succeeds:
   - overwrite the cached URL
   - continue playback transparently
7. If refresh fails:
   - keep queue state intact
   - set a user-facing playback error
8. Local playback and lyric fetching must continue to work regardless of stream resolver failures.

### Operational Requirements

- Cache lookups must be fast and file-based.
- Endpoint failures must produce readable errors instead of raw aggregate transport errors.
- The design must fit the current Electron main/preload/renderer split.

## Architecture

### 1. `stream-url-repository`

Responsibilities:

- Persist stream URL records to disk
- Load cached stream URL records by track key
- Overwrite stale entries after a successful refresh

This module does not call network endpoints.

### 2. `netease-client`

Responsibilities:

- Try multiple public stream endpoints in order
- Return the first playable URL
- Return readable failure information when all endpoints fail

This module does not own caching.

### 3. `online playback resolver`

Responsibilities:

- Read cache before network resolution
- Return cached URLs for first playback attempts
- Force-refresh once when playback failure indicates the cached URL is no longer usable
- Save refreshed URLs back through the repository

This module connects caching and endpoint fallback into one playback-facing API.

### 4. `renderer playback integration`

Responsibilities:

- Request resolved online stream URLs through one action
- Detect online playback failure and trigger one automatic refresh attempt
- Surface the stable fallback error only after refresh also fails

## Data Model

### `StreamUrlRecord`

Fields:

- `trackKey`
- `url`
- `sourceEndpoint`
- `fetchedAt`
- `lastValidatedAt`

### `trackKey`

Preferred format:

- `netease:<sourceTrackId>`

Fallback only if source ID is missing:

- `netease:<title>:<artist>`

## Resolution Flow

### First Playback

1. Renderer asks for playback of an online track.
2. Resolver checks cache by `trackKey`.
3. If cache exists, return cached URL immediately.
4. If cache misses, try endpoints in order until one returns a playable URL.
5. Save the successful URL in the repository.
6. Hand the URL to the audio engine.

### Cached URL Failure

1. Audio playback fails for the current online track.
2. Renderer marks this as a candidate cached URL failure.
3. Resolver is called again with `forceRefresh = true`.
4. Cache is skipped for this refresh attempt.
5. Resolver retries network endpoints in order.
6. If a new URL is found:
   - save it
   - update the current track
   - retry playback once

### Refresh Failure

If refresh also fails:

- stop automatic retries
- preserve queue and selected track
- show a stable error such as `当前歌曲暂不可播放，请稍后重试`

## Cache Strategy

- Cache is persistent on disk.
- Cache does not expire on a timer in the first implementation.
- A cached URL is only considered stale after a real playback failure.
- A successful refresh overwrites the prior record.

Suggested location:

- `data/cache/streams/<encoded-track-key>.json`

Using the current app layout, this should live under the app user data cache directory alongside lyric cache storage.

## Error Handling

- If one stream endpoint fails, continue to the next endpoint.
- If all endpoints fail, return one readable resolution error with the last cause attached.
- If cached playback fails and refresh fails, show one user-facing playback error and stop retrying.
- Never throw raw transport aggregation details into the renderer UI.

## Testing Strategy

### Main Process Tests

- endpoint fallback succeeds on second endpoint
- successful result writes stream cache
- cache hit avoids endpoint calls
- forced refresh ignores cache and overwrites record
- full failure returns readable resolution error

### Renderer Tests

- first play of online song can use cached URL
- playback failure triggers exactly one automatic refresh
- refresh success resumes playback
- refresh failure sets playback error without crashing Vue

### Regression Priorities

Do not regress:

- local playback
- lyric fetch and retry
- queue-end stop behavior
- structured-clone-safe queue serialization

## Implementation Order

1. Add `stream-url-repository`.
2. Refactor stream URL resolution into a repository-backed resolver.
3. Extend `netease-client` endpoint fallback support where needed.
4. Update renderer playback handling to auto-refresh once on online playback failure.
5. Add tests for cache hit, refresh success, and refresh failure.

## Risks and Decisions

- Public endpoints may remain unstable; fallback improves reliability but cannot guarantee availability.
- Persistent caching will improve repeat playback speed but requires clean overwrite semantics on failure.
- One automatic refresh attempt is the right balance between resilience and avoiding hidden retry loops.

## Decision Summary

- Stay NetEase-first for online playback
- Use multiple public stream endpoints in order
- Persist successful stream URLs on disk
- Reuse cached URLs until real playback failure
- Auto-refresh once on failure, then show a stable playback error
