# Local Library Metadata Enhancement Design

**Date:** 2026-05-07

**Scope:** Enhance the existing local library flow with richer metadata extraction, artwork resolution, incremental caching, and scan progress reporting. This design does not cover playback modes or NetEase integration.

## Goal

Upgrade the current local music scanner from filename-based guessing to a metadata-aware pipeline that can:

- Extract complete local tags from supported audio files
- Resolve artwork from embedded images, folder images, or a fallback cover
- Cache normalized track records and artwork for fast subsequent scans
- Perform incremental rescans using file fingerprints
- Stream progress and partial results back to the renderer during scanning

## Non-Goals

- Editing or writing tags back to local files
- Watching folders continuously for background changes
- Full-text search indexing
- Playback mode strategy changes
- NetEase content ingestion

## Current State

The app already supports:

- Recursive local file discovery in [library.js](/C:/Users/zys/Desktop/codexMusicDesk/electron/main/library.js)
- Queue-based playback state in [player.js](/C:/Users/zys/Desktop/codexMusicDesk/electron/main/player.js)
- Renderer-side local library listing and playback initiation

The current scanner only derives metadata from filenames and directory names. It does not parse embedded tags, artwork, duration, or persist a reusable cache.

## Requirements

### Functional Requirements

1. Parse complete local tags when present:
   - title
   - artist
   - album
   - album artist
   - composer
   - genre
   - year
   - track number
   - disc number
   - duration
   - lyrics
   - comment

2. Resolve artwork using this priority:
   - embedded artwork in audio file
   - sibling folder artwork such as `cover.jpg`, `folder.jpg`, `front.jpg`
   - fallback default cover

3. Cache normalized metadata and artwork for later scans.

4. Support incremental rescans using:
   - file path
   - file size
   - modified time

5. Stream scan progress and partial results to the renderer so the list updates before the full scan completes.

6. Keep the library usable during scanning. Parsed tracks should be playable as soon as they arrive.

### Operational Requirements

- Single-file parse failures must not abort the scan.
- Missing metadata must fall back gracefully to filename-derived values.
- The design must fit the current Electron main/preload/renderer split.

## Architecture

The local metadata enhancement will be split into four modules in the main process.

### 1. `library-scanner`

Responsibilities:

- Recursively discover audio files under a configured root
- Produce file fingerprints
- Compare discovered files with cached records
- Split the file set into `unchanged`, `new`, `updated`, and `removed`

This module does not parse tags or write cache files.

### 2. `metadata-parser`

Responsibilities:

- Parse audio metadata using `music-metadata`
- Normalize extracted tags into the app's `TrackRecord`
- Fallback to filename-derived title and artist when tags are missing

This module does not own folder traversal or cache writes.

### 3. `artwork-cache`

Responsibilities:

- Resolve artwork source using the configured priority chain
- Extract embedded pictures when present
- Reuse folder artwork when available
- Persist artwork files to a stable cache directory using content hashes
- Return a stable cover path for renderer consumption

This module isolates image handling from the general track parser.

### 4. `library-repository`

Responsibilities:

- Load and save the cached library index
- Merge scan results into the persisted index
- Record source-level scan state and counters
- Provide stable list output for the renderer

This module owns local persistence and no parsing logic.

## Data Model

### `LibrarySource`

Represents one scan root.

Fields:

- `id`
- `rootPath`
- `lastScanAt`
- `trackCount`
- `status`
- `lastSummary`

### `TrackRecord`

Represents one normalized playable local track.

Fields:

- `id`
- `source`
- `filePath`
- `fileName`
- `title`
- `artist`
- `album`
- `albumArtist`
- `composer`
- `genre`
- `year`
- `trackNumber`
- `discNumber`
- `duration`
- `bitrate`
- `sampleRate`
- `lyrics`
- `comment`
- `coverArtType`
- `coverArtPath`
- `coverArtHash`
- `fileSize`
- `mtimeMs`
- `contentHash`
- `lastParsedAt`

### `ArtworkRecord`

Represents one cached cover image.

Fields:

- `id`
- `kind`
- `sourcePath`
- `cachePath`
- `mimeType`
- `width`
- `height`
- `hash`

## Scan Flow

### First Full Scan

1. Renderer requests a scan for a root path.
2. Main process loads cached source/index state if present.
3. `library-scanner` discovers candidate audio files.
4. Main process emits discovery progress to the renderer.
5. Files are fingerprinted and compared against cache.
6. Unchanged files are rehydrated from cache immediately.
7. New or changed files are parsed in batches.
8. Each parsed batch is normalized, artwork-resolved, written to cache, and emitted to the renderer.
9. Removed files are pruned from the cached index.
10. Final summary is written and emitted as scan completion.

### Incremental Rescan

1. Renderer requests another scan for the same root.
2. Cached records are loaded first.
3. File system results are compared by `filePath + fileSize + mtimeMs`.
4. Unchanged records are reused without reparsing.
5. Only new or updated files go through metadata parsing and artwork caching.
6. Removed records are deleted from the source index.
7. Completion summary reports reused, updated, added, removed, and failed counts.

## Progress Reporting

Progress will be event-driven instead of returning only one final response.

### Commands

- `library:scan:start`
- `library:scan:status`
- `library:tracks:list`

`library:scan:stop` is reserved for future work and not required in the first implementation.

### Events

#### `library:scan:progress`

Fields:

- `sourceId`
- `phase`
- `discovered`
- `parsed`
- `cached`
- `updated`
- `removed`
- `failed`
- `currentPath`

#### `library:scan:batch`

Fields:

- `sourceId`
- `tracks`
- `mode`

`mode` is `cached` or `parsed` so the renderer can distinguish reused items from newly parsed ones if needed.

#### `library:scan:complete`

Fields:

- `sourceId`
- `summary`

#### `library:scan:error`

Fields:

- `sourceId`
- `message`
- `filePath`

## Renderer Interaction Model

The renderer should show a visible scanning state and update incrementally.

### Local Library Page

- User enters a root path and starts scanning.
- The page immediately shows a scanning status area.
- Cached tracks can appear quickly before new parsing finishes.
- Parsed tracks stream into the list in batches.
- Already parsed tracks remain playable during the scan.

### Progress UX

The first implementation should display:

- current phase
- discovered count
- parsed count
- reused cached count
- failed count

No fake percentage bar should be used in the first implementation.

### List Update Strategy

- Only completed track records are inserted into the list.
- The list is sorted consistently after insertion.
- Suggested first sort: `artist -> album -> discNumber -> trackNumber -> title`.

## Metadata Parsing Strategy

The implementation will use `music-metadata` from the main process.

Normalization rules:

- Prefer embedded tags when present
- Fallback title/artist from filename parsing
- Fallback album from parent folder name
- Missing optional tags remain `null` or empty as appropriate

## Artwork Resolution Strategy

Artwork priority:

1. embedded artwork
2. folder artwork named `cover.jpg`, `folder.jpg`, or `front.jpg`
3. fallback default image

All resolved artwork is copied or extracted into a local cache path.

Rules:

- Use content hash naming for deduplication
- Reuse cached artwork files when the hash already exists
- Store only references in `TrackRecord`

## Persistence Layout

The first implementation should use JSON-based persistence.

- `data/library/index.json`
- `data/library/scans/<source-id>.json`
- `data/library/artwork/<hash>.jpg`
- `data/library/artwork/<hash>.png`
- `data/library/fallback/default-cover.png`

`index.json` stores normalized library records. `scans/` stores source-level scan summaries and state. `artwork/` stores resolved cover images.

SQLite can replace `index.json` later without changing the high-level scan flow.

## Error Handling

- If a file cannot be parsed, record the failure and continue.
- If embedded metadata is malformed, fallback to filename-derived values.
- If artwork extraction fails, fallback to folder art or default art.
- If the scan root does not exist, return a fast failure and no long-running scan state.

## Testing Strategy

### Unit Tests

- file discovery and extension filtering
- fingerprint change detection
- metadata normalization
- artwork priority resolution
- cache merge behavior

### Integration Tests

- first full scan returns parsed records
- incremental scan reuses unchanged cache records
- updated files are reparsed
- removed files are deleted from index
- progress events are emitted in expected phases

### Manual Verification

- scan a small folder with mixed metadata quality
- confirm duration, album, and cover display in the UI
- rescan unchanged files and confirm improved performance

## Implementation Order

1. Add `music-metadata` and parse one file end-to-end.
2. Refactor `electron/main/library.js` into scanner, parser, repository, and artwork helpers.
3. Add artwork extraction and hashed artwork cache.
4. Add progress and batch IPC events.
5. Add JSON cache persistence and incremental rescan behavior.
6. Update renderer state and UI to show richer metadata and scan progress.

## Risks and Decisions

- JSON persistence is acceptable for the current app size, but may need replacement once search and multi-root libraries arrive.
- Embedded artwork can be large, so extraction should avoid keeping unnecessary buffers alive longer than needed.
- Tag quality varies widely in local music collections, so fallback behavior is required and not optional.

## Decision Summary

- Use `music-metadata` for local parsing
- Use `embedded -> folder -> fallback` artwork resolution
- Use `real-time parse + persistent cache + incremental update`
- Use event-driven scan progress with batched renderer updates
- Use JSON index and artwork cache for the first implementation
