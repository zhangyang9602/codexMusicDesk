# Favorites Feature Design

**Date:** 2026-05-10

**Scope:** Add a first-class favorites feature for both local and online tracks. The first release includes track-level favorite and unfavorite actions, a dedicated favorites page, local persistence, search, filtering, and sorting. The underlying storage should be designed so playlists can be added later without replacing the data model.

## Goal

Let the user save songs they care about and return to them quickly by:

- favoriting both local and online tracks from the main listening surfaces
- browsing all favorites on a dedicated page
- searching and filtering favorites without losing playback context
- keeping the storage model compatible with a future playlist system

## Non-Goals

- User-created playlists in this iteration
- Folder import or export of favorites
- Cloud sync or account-bound favorites
- Batch selection and batch operations
- Drag-and-drop ordering of favorites
- Auto-removal when a local file disappears

## Current State

The app currently supports:

- local library scanning and playback
- online discovery and playback
- recent playback history in the renderer player store
- playback queue management

The app does not currently support:

- a persistent favorites data model
- any dedicated user media repository beyond settings and playback state
- a favorites page or navigation entry
- search or filtering over a user-curated list

## Product Direction

This release should feel like a natural extension of the current player rather than a separate library system. The user should be able to favorite a song wherever they encounter it, then revisit it from a single focused page.

The storage layer should be shaped for future growth:

- `favorites` ships now
- `playlists` is intentionally reserved in the same repository format
- renderer screens should talk to a favorites-focused store instead of directly to disk or settings

## UX Summary

### Favorite entry points

Favorite and unfavorite controls appear in:

- local library page
- discover page
- playback page for the current track
- favorites page itself

These actions should be immediate and non-modal.

### Favorites page

Add a new top-level route and navigation item for favorites. The page should support:

- list display of all favorite tracks
- click-to-play behavior
- inline unfavorite
- free-text search
- source filter: all, local, online
- downloaded filter: all, downloaded only
- sorting:
  - default by favorite time descending
  - optional title/artist-oriented sorting

### Empty states

The page must distinguish between:

- no favorites have been created yet
- favorites exist, but the current search/filter returns no matches

## Architecture

### 1. User media repository

Add a dedicated Electron main repository for user-curated media state. This is not a settings concern and should not be stored in the settings JSON.

The repository owns:

- loading the user media document from disk
- validating and normalizing stored data
- persisting updates atomically

The first shipped collection is `favorites`, but the top-level document should already reserve space for future `playlists`.

### 2. Favorites controller / IPC surface

Expose a favorites-focused API from Electron main. This controller should provide:

- list all favorites
- add or update a favorite
- remove a favorite
- toggle favorite state for a track
- query whether a given track is favorited

Renderer code should not compose file paths or manually mutate the persisted document.

### 3. Favorites store

Add a renderer store dedicated to favorites state and derived views.

Responsibilities:

- hydrate favorites from the main process
- toggle favorite state from any page
- expose `isFavorited(track)` for buttons
- expose derived filtered and sorted lists for the favorites page
- merge updated track metadata when a later track snapshot is richer than the stored one

### 4. View integration

Existing pages consume the favorites store in a lightweight way:

- show favorite state
- toggle favorite state

The favorites page additionally consumes the store's search, filter, and sort state.

## Data Model

## Top-level document

```json
{
  "version": 1,
  "updatedAt": "2026-05-10T12:00:00.000Z",
  "favorites": [],
  "playlists": []
}
```

`playlists` remains unused in this release, but the field is intentionally present to avoid another format migration for the next feature.

## Favorite item

Each favorite stores a track snapshot rather than only a track id.

Required fields:

- `id`
- `sourceType`
- `source`
- `title`
- `artist`
- `album`
- `favoritedAt`

Important display and behavior fields to preserve when available:

- `sourceTrackId`
- `path`
- `fileName`
- `duration`
- `coverArtPath`
- `coverArtUrl`
- `downloadStatus`
- `downloadPath`
- `streamUrl`
- `streamUrlExpiresAt`

Rationale:

- the favorites page must render even when the source view is not loaded
- online tracks need enough identity to replay and refresh stream state later
- downloaded-state filtering should not require refetching every item

## Identity and deduplication

Use the app's existing `track.id` as the canonical favorite key.

Rules:

1. Favoriting an already-favorited track updates the stored snapshot instead of duplicating it.
2. Local and online tracks keep their current id schemes.
3. A track can only appear once in favorites.

## Behavior Rules

### Add favorite

When the user favorites a track:

1. Normalize the current track snapshot.
2. If the track is not already favorited, add it with a fresh `favoritedAt`.
3. If it already exists, refresh the stored snapshot but keep the existing `favoritedAt` unless the product explicitly wants "re-favorite bumps to top". This release should preserve the original favorite timestamp.

### Remove favorite

When the user unfavorites a track:

1. Remove the item by `track.id`.
2. Persist immediately.
3. Update every visible page through store reactivity.

### Metadata refresh

If the app later encounters a richer snapshot for a favorited track, the store may merge updated metadata into the stored favorite. Examples:

- online track later gains a better cover
- downloaded state changes from idle to ready
- lyrics-related or playback-related fields become more complete

This merge must not change `favoritedAt`.

### Missing local files

If a local file is deleted after being favorited:

- keep the favorite entry
- allow the UI to continue showing it
- surface playback failure through the existing playback behavior when the user tries to play it

Favorites are bookmarks, not file-system truth.

### Online track playback

If a favorited online track has an expired stream URL:

- reuse the existing online playback refresh path
- do not require the user to re-favorite or reopen discover first

## Favorites Page Behavior

### Search

The first release should support text matching over:

- title
- artist
- album

Case-insensitive matching is sufficient.

### Filters

Source filter:

- all
- local
- online

Downloaded filter:

- all
- downloaded only

For downloaded filtering, match entries whose `downloadStatus` is `ready` or that otherwise have a reliable local downloaded path according to the current download model.

### Sorting

Supported sorting:

- `favoritedAt desc` as the default
- title/artist-oriented sorting as the alternate mode

The UI can express the alternate mode as a single "song info" sort option if that keeps the first release simpler.

## Page-Level Integration

### Library view

Add a favorite toggle to each track row.

Requirements:

- must not break existing row click-to-play behavior
- must not interfere with cover click opening lyrics
- state should update immediately after toggling

### Discover view

Add a favorite toggle to each result row.

Requirements:

- works for online tracks
- does not interfere with existing play / queue actions

### Playback view

Add a favorite toggle for the current track summary area.

Requirements:

- visible only when a current track exists
- reflects the favorite state of the current item

### Favorites view

Add a new route and navigation entry.

The page should show:

- header and count
- search input
- source filter
- downloaded filter
- sort selector
- favorite rows with play and unfavorite actions

Each row should display:

- cover art when available
- title
- artist
- album
- source indicator
- duration when available
- download-ready state when relevant

## Error Handling

- Repository read failure should fall back to an empty favorites list rather than crash the app.
- Repository write failure should surface a non-blocking UI error where practical and should not corrupt in-memory state.
- Invalid stored document structure should be normalized back to an empty valid shape.

## Testing Strategy

### Main-process tests

- create and load the user media repository document
- add a favorite
- remove a favorite
- deduplicate by `track.id`
- preserve `favoritedAt` when metadata is refreshed
- keep reserved `playlists` structure intact

### Renderer store tests

- hydrate favorites from IPC
- toggle favorite on and off
- report `isFavorited(track)` correctly
- apply search filtering
- apply source filtering
- apply downloaded-only filtering
- apply default and alternate sorting
- merge richer track metadata into an existing favorite

### View and template tests

- library view includes a favorite action
- discover view includes a favorite action
- playback view includes a favorite action for current track
- shell includes a favorites navigation entry
- favorites view includes search, filters, sorting, and row actions

### Interaction regression tests

- local track can be favorited and appears on the favorites page
- online track can be favorited and appears on the favorites page
- unfavoriting removes it from the page immediately
- downloaded-only filter excludes non-downloaded tracks
- clicking favorite controls does not trigger unintended row playback

## Risks and Decisions

- Storing full track snapshots creates some duplication, but it makes favorites resilient and keeps rendering simple.
- A future playlist feature may want shared item normalization helpers. This release should keep the repository format general enough to add that later without another persistence reset.
- Favorited local tracks may become stale if the source file changes substantially. That is acceptable for the first release because scan/playback already owns source-of-truth reconciliation.

## Decision Summary

- Build a dedicated user media repository instead of extending settings
- Ship favorites now, reserve playlists in the same document model
- Store full favorite track snapshots keyed by `track.id`
- Add favorite toggles to library, discover, playback, and favorites views
- Add a dedicated favorites page with search, source filtering, downloaded-only filtering, and sort switching
