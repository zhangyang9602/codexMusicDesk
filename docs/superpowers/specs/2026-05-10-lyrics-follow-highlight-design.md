# Lyrics Follow Highlight Design

**Date:** 2026-05-10

**Scope:** Add a dedicated lyric page that opens from the playback cover, keeps the bottom player bar visible, and presents lyrics in a NetEase Cloud Music-like style with current line emphasis, surrounding-line dimming, and smooth automatic scrolling that follows playback progress. This design does not change lyric fetching, search, queue management, or audio playback behavior.

## Goal

Make lyrics easier to read during playback by:

- parsing lyric text into displayable lines
- highlighting the currently active line
- smoothly scrolling the lyric view to keep the active line in view
- opening a dedicated lyric page from the cover while keeping playback controls visible
- preserving a readable fallback for lyrics without timestamps

## Non-Goals

- Karaoke-style word-by-word animation
- Lyric translation display
- Audio waveform syncing
- Changing the public lyric source or cache rules
- Changing playback controls, queue behavior, or online search behavior

## Current State

The app already has:

- current-track lyric text in [playerStore.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/stores/playerStore.js)
- a playback view that renders lyrics as plain text in [PlaybackView.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/views/PlaybackView.js)
- a shell that keeps the bottom player bar mounted in [AppShell.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/shell/AppShell.js)
- playback progress updates in the shared player store

The current gaps are:

- lyrics are rendered as an undifferentiated text block
- there is no active-line state
- there is no scroll-follow behavior
- long lyric content feels dense and hard to scan during playback
- lyrics live only inside the playback surface instead of a dedicated page

## Requirements

### Functional Requirements

1. Parse lyric content into display lines.
2. Support timestamped LRC lines when available.
3. Maintain an active lyric line based on current playback position.
4. Smoothly scroll the lyric viewport so the active line stays near the center.
5. Dim inactive lines and emphasize the active line.
6. Fall back to plain, readable text when no timestamps are available.
7. Reset lyric position cleanly when the current track changes.
8. Keep lyric retry and lyric loading/failure states intact.

### UI Requirements

- The current line should be visually distinct without becoming flashy.
- Surrounding lines should remain readable and provide context.
- The lyric page should feel focused and immersive without hiding playback controls.
- The interaction should fit the existing dark desktop UI and not introduce a new visual theme.
- The same lyric presentation should be usable in the playback page preview and the dedicated lyric page.

## Architecture

### 1. Lyric line model

Responsibilities:

- convert raw lyric text into a list of lines
- extract timestamps from LRC-style text
- preserve plain-text fallback lines when timestamps are absent

This model should be a small renderer-side helper, not a new backend service.

### 2. Active-line selector

Responsibilities:

- map playback position to one active line
- update only when the active line actually changes
- keep the selection deterministic for repeated progress updates

### 3. Lyric viewport

Responsibilities:

- render line-by-line lyric content
- apply active / inactive / loading / failed styles
- scroll the active line into view with smooth motion

### 4. Dedicated lyric route

Responsibilities:

- open the lyric page when the playback cover is clicked
- keep the bottom player bar visible while the route changes
- provide a clear back action to the playback page

### 5. Shared lyric view binding

Responsibilities:

- feed the same lyric line model into the playback page preview and dedicated lyric page
- keep both surfaces visually consistent

## Data Model

### `LyricLine`

Fields:

- `index`
- `timeMs`
- `text`
- `isActive`

### `LyricViewState`

Fields:

- `rawLyrics`
- `lines`
- `activeIndex`
- `status`

Status values:

- `loading`
- `ready`
- `failed`
- `idle`

## Presentation Rules

### Timestamped lyrics

- show one line per row
- highlight the active line
- dim lines above and below the active line
- keep the active line near the vertical middle when playback is running

### Plain-text lyrics

- render as readable paragraph-like line rows
- do not invent fake timestamps
- do not show active-line animation if there is no timing data
- keep the same spacing and typography so the view still feels polished

### Loading and failure states

- loading should remain a simple text state
- failure should still show the retry action
- lyric display should not jump to an empty layout while the fetch is pending

### Entry and exit

- Clicking the cover in the playback surface should navigate to the dedicated lyric page.
- The bottom player bar should remain visible during lyric-page navigation.
- Returning from the lyric page should restore the playback page without resetting playback state.

## Playback Sync Rules

1. When the track changes, clear the active lyric position.
2. When progress updates arrive, recompute the active line from playback time.
3. When the active line changes, update the viewport scroll target.
4. When playback pauses, preserve the current active line and scroll position.
5. When playback resumes, continue following from the current active line.

## Scroll Behavior

- The lyric list should scroll smoothly, not snap aggressively.
- Active-line centering should be stable enough to avoid jitter during small progress updates.
- Manual user scrolling should not fight the player every frame; the view should only resume auto-follow once playback progression naturally advances to a new active line.
- If lyric content is short, the view should remain vertically balanced rather than pinned hard to the top.
- The lyric page should keep enough top and bottom padding to feel like a full-page reading surface.

## Testing Strategy

### Renderer tests

- parse timestamped lyrics into lines
- map playback position to the expected active line
- render an active line and inactive lines with distinct states
- preserve plain-text lyric display when no timestamps are present
- reset lyric highlight state on track change
- navigate from the playback cover to the lyric page
- preserve playback state while switching between playback and lyric pages

### Visual verification

- playback page cover entry into lyric page
- lyric page with timestamped lyrics
- lyric page with plain-text lyrics
- active-line centering at different progress positions

## Risks and Decisions

- Public lyric content may contain mixed timestamped and plain lines, so fallback behavior must stay forgiving.
- A full word-level karaoke renderer would be larger than needed for this pass.
- Keeping the same lyric model in both the playback page preview and the dedicated lyric page avoids duplicated state logic.
- The scroll effect should stay restrained; the goal is readability, not motion.

## Decision Summary

- Parse LRC lyrics into line state in the renderer
- Highlight the current line and keep it centered with smooth scrolling
- Fall back cleanly for plain-text lyrics
- Open a dedicated lyric page from the playback cover while keeping the bottom player visible
- Share the same lyric presentation between playback page preview and the lyric page
