# Local Lyrics Alignment Design

**Date:** 2026-05-10

**Scope:** Generate and cache word/character timing data locally so lyrics can follow playback at true sub-line granularity. This design keeps the current lyric fetch flow, adds an offline alignment pipeline in Electron main, and lets the renderer consume token-level timing for karaoke-style highlighting.

## Goal

Make lyrics feel tightly synced by:

- splitting lyric text into tokens
- estimating token timing against the audio track locally
- caching alignment output on disk
- reusing cached timing during playback
- falling back to the current line-level highlight when alignment cannot be produced

## Non-Goals

- Changing lyric sources or public lyric search
- Requiring a remote alignment service
- Adding login, playlists, or community lyric editing
- Perfect studio-grade transcript alignment for every track

## Current State

The app already has:

- raw lyric text on the track payload
- line-based parsing and playback position matching in [src/renderer/utils/lyrics.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/utils/lyrics.js)
- a lyrics service and cache in Electron main
- renderer support for per-character fill rendering in [src/renderer/views/LyricsView.js](/C:/Users/zys/Desktop/codexMusicDesk/src/renderer/views/LyricsView.js)
- audio playback time updates from the HTML audio engine

The current gaps are:

- timing data stops at the line level
- character fill is inferred from line duration, not measured token timing
- nothing persists a generated alignment result
- playback has no separate alignment readiness state

## Approach

Use a local forced-alignment pipeline:

1. Normalize lyrics into tokens.
2. Extract coarse timing cues from the audio track.
3. Match tokens to the audio timeline with a deterministic aligner.
4. Store the result as structured timing data beside the lyric cache.
5. Render the structured timing directly when available.

This gives us real word/character timing without depending on any online service.

## Requirements

### Functional Requirements

1. Generate token-level timing data locally for tracks that have lyrics and a playable audio source.
2. Cache successful alignment results on disk.
3. Reuse cached alignment before recomputing.
4. Support CJK lyrics and Latin lyrics.
5. Preserve punctuation and whitespace for display, but do not force equal timing on them.
6. Fall back to existing line-level highlighting when alignment fails or is unavailable.
7. Invalidate cached alignment when the underlying audio file or lyric text changes.

### Quality Requirements

- Alignment should be deterministic for the same audio and lyric input.
- Playback should never wait on alignment before starting audio.
- A failed alignment must not block ordinary lyric display.
- The alignment output should be compact enough to cache with the track metadata.

## Architecture

### 1. Alignment repository

Store alignment payloads on disk beside cached lyrics.

Responsibilities:

- save structured alignment results
- load cached results by track key
- compare audio and lyric fingerprints before reuse

### 2. Alignment service

Run in Electron main and own the alignment pipeline.

Responsibilities:

- accept a track with lyrics and a local audio path or streamable source
- normalize lyric text into tokens
- analyze audio to produce timing hints
- run a deterministic aligner
- return a structured timing payload or a failure state

### 3. Token model

Represent the lyric as ordered tokens rather than raw text.

Fields:

- `index`
- `text`
- `kind` (`word`, `char`, `punctuation`, `space`)
- `startMs`
- `endMs`
- `confidence`

### 4. Renderer lyric adapter

Choose the best available lyric timing at render time.

Priority:

1. cached token timing
2. generated token timing from the current session
3. current line-level progress fallback

### 5. Playback integration

Kick off alignment after lyrics are ready and a track becomes active, but do it in the background so playback remains immediate.

## Alignment Strategy

Use a two-stage local approach:

1. **Tokenization**
   - Split CJK text into characters.
   - Split Latin text into words, keeping punctuation as separate tokens.
   - Preserve original display text.

2. **Forced alignment**
   - Build a coarse audio timeline from audio energy/onset patterns.
   - Estimate token placement by distributing text across the timeline.
   - Refine token boundaries using local audio peaks and token weights.

This does not need to be perfect on day one. It needs to be stable, cacheable, and better than line-only timing.

## Cache Rules

- Cache key should include track identity, lyric hash, and audio fingerprint.
- Reuse cached alignment only when all three still match.
- Store failures only as transient state, not as permanent negative cache entries.
- Keep cached alignment separate from raw lyric text so existing lyric flow stays unchanged.

## Fallback Rules

1. If alignment exists, use it.
2. If alignment generation is in progress, keep showing the current lyric view.
3. If alignment fails, keep line-level highlighting and do not surface a hard error.
4. If the track has no lyrics, keep the existing empty/failure states.

## Testing Strategy

### Repository tests

- save and load alignment payloads
- invalidate cache when lyric or audio fingerprints change
- avoid writing permanent failure entries

### Service tests

- tokenization for CJK and Latin lyrics
- structured payload creation for a sample track
- fallback when audio timing cannot be produced

### Renderer tests

- prefer token timing when available
- fall back to line timing when alignment is missing
- keep existing lyric page states intact

## Risks and Decisions

- True forced alignment is more complex than current line highlighting, so the first version should optimize for robustness over precision.
- Local audio analysis may be expensive for large libraries, so generation must be backgrounded and cached.
- Some tracks will still only align well at a coarse level; the fallback path is part of the design, not a bug.

## Decision Summary

- Generate alignment locally in Electron main
- Cache token-level timing by track and fingerprint
- Prefer cached token timing in the renderer
- Fall back to the existing line-based lyric flow when alignment is missing
