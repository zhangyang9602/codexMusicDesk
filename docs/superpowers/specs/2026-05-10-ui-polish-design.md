# Codex Music Desk UI Polish Design

## Goal

Create a restrained, professional desktop music player UI without changing the product model or adding major features. The polish pass should fix garbled Chinese copy, improve readability, reduce visual noise, and keep the existing navigation and playback workflow familiar.

## Direction

Use the "quiet record library" direction:

- Dark neutral base with warm amber and soft teal accents.
- Stable desktop layout: left navigation, central content, right track details and lyrics, bottom player.
- Fewer decorative gradients and less card-on-card styling.
- Compact, scannable lists suited to repeated music browsing.
- Rounded corners no larger than 8px for most controls and panels, except circular transport controls and album art where appropriate.

## Scope

In scope:

- Replace mojibake text in renderer UI with clear Simplified Chinese.
- Refresh the global CSS palette, spacing, typography, buttons, inputs, lists, empty states, drawer, and player bar.
- Improve view templates where markup needs better semantics or class hooks for styling.
- Keep existing routes, stores, IPC calls, playback behavior, search behavior, scanning behavior, and tests intact.
- Add responsive rules for narrow windows so the player bar, drawer, and track rows remain readable.

Out of scope:

- New playback features.
- New settings behavior.
- Large navigation redesign.
- Custom icons or an icon package unless already present.
- Changes to Electron main-process behavior.

## View Behavior

### Shell

The shell remains a three-region desktop app. The sidebar should feel lighter and more navigable, with clear active route styling. The topbar search can remain visual-only if it is not wired to global search, but its placeholder must not imply unsupported behavior beyond the current app's scope. The right drawer should present current track metadata and lyrics with improved hierarchy and wrapping.

### Home

The home page continues to show recent tracks. Empty state text should explain how to populate the list. Track rows should prioritize title and artist, with album and duration secondary.

### Discover

The discover page keeps the online search form and result actions. Search and queue buttons should be visually distinct but restrained. Error messages remain visible near the form.

### Library

The library page keeps the local folder input, scan button, progress text, scan summary, and track list. Long paths and track metadata must wrap or truncate cleanly without overlapping.

### Playback

The playback page should feel like the focused listening view: current track summary, queue, and lyrics. It should use the same row and panel language as the rest of the app.

### Settings

Settings remains a placeholder page, but with polished copy and styling consistent with the app.

## Error Handling And States

- Loading, disabled, empty, active, and error states should remain visible and distinct.
- Missing album art should use a subtle neutral/accent placeholder.
- Missing lyrics and failed lyric download states should continue to offer retry when available.
- Long Chinese and file path text must not overflow its container.

## Testing And Verification

Run the existing test suite after implementation:

```bash
npm test
```

Also run a browser or Electron visual check if possible:

- Home page with empty/recent state.
- Discover page with empty/search result state where available.
- Library page at a narrow width and normal desktop width.
- Playback page with and without current track data.

## Acceptance Criteria

- All visible renderer copy affected by this pass is readable Simplified Chinese.
- The app no longer reads as a one-note blue/purple gradient UI.
- Track rows, playback controls, and drawer content remain readable at common desktop widths.
- Existing tests pass.
- No functional regression to playback, queue, online search, lyrics retry, or library scan flows.
