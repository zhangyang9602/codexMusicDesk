# Online Track Download Design

**Date:** 2026-05-10

**Scope:** Add local-file downloading for online tracks so a NetEase song can be saved to disk, appear in the local library, and play like any other local file. This design keeps streaming playback intact and does not change search, lyrics, or queue behavior.

## Goal

Let the user download an online track into a normal audio file by:

- resolving a playable stream URL
- saving the audio to a local download folder
- registering the downloaded file in the local library
- exposing progress, completion, and failure state in the UI

## Non-Goals

- DRM bypass or format conversion
- Batch playlist export
- Resume after process restart
- Downloading lyrics as separate files
- Replacing streaming playback with downloads

## Current State

The app already has:

- online track search and stream URL resolution in Electron main
- a local library scanner that indexes audio files from folders
- a renderer player store that can play both local and online tracks
- cover buttons that already open the lyric page

The current gaps are:

- there is no download action for online tracks
- there is no download queue or progress state
- downloaded files are not written into a library-managed folder
- no UI shows what has been downloaded already

## Proposed UX

Download should feel like a normal track action:

- online search results get a download button
- playback view gets a download button for the current online track
- downloaded tracks should appear in the local library after the file is written
- if a track is already downloaded, the UI should show it as available locally instead of offering a duplicate download

## Architecture

### 1. Download service

Run in Electron main and own the end-to-end download job.

Responsibilities:

- accept a track record
- resolve a fresh playable stream URL if needed
- stream bytes to a local file
- emit download progress events
- write completion metadata for the local library

### 2. Download repository

Persist download state on disk.

Responsibilities:

- store completed download records
- store active job metadata when a download is in progress
- look up whether a track has already been downloaded

### 3. Local file writer

Write the remote stream into a stable local path.

Responsibilities:

- sanitize artist/title into a filename
- infer or preserve a playable file extension
- avoid overwriting an existing file unless explicitly told to replace it

### 4. Renderer download state

Expose download actions and status in the player store.

Responsibilities:

- start downloads from search results and playback
- surface per-track download state
- reflect failures without breaking playback

### 5. Library integration

After a download completes, the file should live in a folder the library scanner can index.

Preferred behavior:

- use a dedicated downloads folder under the app data directory or a user-selected folder
- trigger a local library refresh for that folder after completion
- treat the downloaded file like any other local track on the next scan

## Data Model

### `DownloadJob`

Fields:

- `id`
- `trackKey`
- `track`
- `status`
- `outputPath`
- `bytesWritten`
- `contentLength`
- `startedAt`
- `finishedAt`
- `errorMessage`

### `DownloadedTrackRecord`

Fields:

- `trackKey`
- `downloadPath`
- `fileName`
- `sourceTrackId`
- `title`
- `artist`
- `album`
- `downloadedAt`
- `contentHash` when available

## Download Rules

1. Resolve a usable stream URL before starting the file write.
2. If the track is already local and has a file path, do not download it again.
3. If a downloaded file already exists for the same track key, reuse it.
4. Save the file under a deterministic name so repeated downloads are predictable.
5. Prefer the current playable stream URL over a stale cached one when the user explicitly downloads.
6. Surface failure when the stream cannot be resolved or the write fails.

## File Naming

Use a stable sanitized filename:

- base name from `artist - title`
- fallback to `title`
- fallback to `track-<short-id>`
- preserve the stream extension when it is known

If a same-named file already exists, append a short disambiguator before writing.

## UI Rules

- Search results should show a download action for online tracks.
- The playback page should show a download action for the current online track.
- A downloaded track should no longer look “remote-only”.
- Progress should be subtle and fit the current dark desktop style.
- Failure should be visible but not modal unless the download is actively in progress in the current view.

## Integration Points

### Electron main

Add:

- download service
- download repository
- IPC handlers for start, cancel, and status lookup

### Renderer

Add:

- download actions in search results and playback
- status state in the player store
- optional download list UI if needed for active jobs

### Library scan

Downloaded files should live in a folder the existing scanner already knows how to index.

## Testing Strategy

### Main-process tests

- resolve a stream and write it to disk
- reuse an existing download record
- fail cleanly when the stream is unavailable

### Renderer tests

- expose download actions from search results and playback
- render a downloaded state instead of duplicate download buttons
- keep playback working while a download is in progress

### Integration tests

- completed downloads appear in the local library after a rescan
- a downloaded track can be played as a local file

## Risks and Decisions

- Downloading remote audio may be slower than the rest of the app, so progress reporting matters more than fancy UI.
- Some online streams may not expose a reliable extension, so the downloader needs a reasonable fallback.
- If the app stores downloads outside the scanned library folder, the user will have files on disk that the app cannot see automatically. The design therefore prefers a library-managed download folder.

## Decision Summary

- Add a main-process download service and on-disk download records
- Save downloads into a library-managed folder
- Expose download state in the renderer
- Treat completed downloads as ordinary local tracks after rescan
