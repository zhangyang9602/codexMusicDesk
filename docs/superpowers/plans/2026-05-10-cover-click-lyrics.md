# Cover Click Lyrics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users click a song cover to show lyrics, using embedded lyrics first and downloading lyrics online when the selected track has none.

**Architecture:** Keep the lyrics service as the central cache/fetch layer. Extend the NetEase client so local tracks without a NetEase id can search by title and artist, then fetch the first matching lyric. Add a renderer store action that selects a lyrics target, fetches lyrics when needed, and updates current queue/recent state. Wire cover buttons in existing views to that action with click propagation stopped.

**Tech Stack:** Electron IPC, NetEase HTTP client, Vue 3 renderer components, Pinia player store, Node test runner.

---

## File Structure

- Modify `electron/main/online/netease-client.js`: add title/artist search fallback in `fetchLyrics`.
- Modify `src/renderer/stores/playerStore.js`: add `lyricsPanelTrack` state and `showLyricsForTrack(track)` action.
- Modify `src/renderer/shell/AppShell.js`: read drawer lyrics from `lyricsPanelTrack || currentTrack`, expose current cover click.
- Modify `src/renderer/views/HomeView.js`: make track cover a click target for lyrics.
- Modify `src/renderer/views/DiscoverView.js`: make result cover a click target for lyrics.
- Modify `src/renderer/views/LibraryView.js`: make local track cover a click target for lyrics.
- Modify `src/renderer/styles/app.css`: style cover buttons and lyrics loading state.
- Modify tests:
  - `tests/electron/main/online/netease-client.test.js`
  - `tests/renderer/player-store-online.test.js`
  - `tests/renderer/template.test.js` or a new focused renderer template test if needed.

## Task 1: Online Lyric Fallback For Local Tracks

**Files:**
- Modify: `electron/main/online/netease-client.js`
- Test: `tests/electron/main/online/netease-client.test.js`

- [ ] **Step 1: Write failing NetEase client test**

Add a test that calls `fetchLyrics` with a local track missing `sourceTrackId`, expects one search request and one lyric request, and returns lyric content.

- [ ] **Step 2: Run NetEase client test**

Run:

```bash
node tests/electron/main/online/netease-client.test.js
```

Expected: fail because `fetchLyrics` currently returns `''` without a NetEase id.

- [ ] **Step 3: Implement fallback**

In `fetchLyrics(track)`, when no id exists, build a query from `track.title` and `track.artist`, call the existing search fallback, normalize the first result, use its `sourceTrackId`, then fetch lyrics with the existing lyrics endpoint.

- [ ] **Step 4: Re-run NetEase client test**

Run:

```bash
node tests/electron/main/online/netease-client.test.js
```

Expected: pass.

## Task 2: Player Store Lyrics Display Action

**Files:**
- Modify: `src/renderer/stores/playerStore.js`
- Test: `tests/renderer/player-store-online.test.js`

- [ ] **Step 1: Write failing store test for local lyric fetch**

Add a test that calls `store.showLyricsForTrack(localTrackWithoutLyrics)`, stubs `window.api.online.getLyrics`, and expects:

- `getLyrics` receives the local track.
- `store.lyricsPanelTrack.lyrics` equals the downloaded lyric.
- `store.lyricsPanelTrack.lyricsStatus` equals `ready`.

- [ ] **Step 2: Run store test**

Run:

```bash
node tests/renderer/player-store-online.test.js
```

Expected: fail because `showLyricsForTrack` does not exist.

- [ ] **Step 3: Implement store action**

Add state:

```js
lyricsPanelTrack: null
```

Add helper behavior:

- If selected track has lyrics, set `lyricsPanelTrack` to serialized track and do not call online lyrics.
- If selected track has no lyrics, set loading state, call `hydrateLyrics(track, true)`, set `lyricsPanelTrack` to the hydrated result.
- If selected track is the current track, update `currentTrack`, matching queue item, and recent tracks.

- [ ] **Step 4: Re-run store test**

Run:

```bash
node tests/renderer/player-store-online.test.js
```

Expected: pass.

## Task 3: Cover Click UI Wiring

**Files:**
- Modify: `src/renderer/shell/AppShell.js`
- Modify: `src/renderer/views/HomeView.js`
- Modify: `src/renderer/views/DiscoverView.js`
- Modify: `src/renderer/views/LibraryView.js`
- Modify: `src/renderer/styles/app.css`
- Test: `tests/renderer/template.test.js`

- [ ] **Step 1: Write failing template assertion**

Update template tests to assert the renderer templates contain `showLyricsForTrack` or `showCurrentLyrics` and `@click.stop` on cover controls.

- [ ] **Step 2: Run template test**

Run:

```bash
node tests/renderer/template.test.js
```

Expected: fail because cover clicks are not wired.

- [ ] **Step 3: Wire views**

In each view, add:

```js
const showLyricsForTrack = async (track) => {
  await playerStore.showLyricsForTrack(track)
}
```

Return it from `setup()`. Replace cover `<div>` elements inside rows with `<button type="button" class="track-cover cover-button" ... @click.stop="showLyricsForTrack(track)" aria-label="查看歌词"></button>`.

In `AppShell.js`, expose a current-track cover click and read drawer data from `lyricsPanelTrack || currentTrack`.

- [ ] **Step 4: Style cover buttons**

Add CSS so cover buttons keep fixed album-art dimensions, remove default padding, and show a subtle focus/hover ring without resizing.

- [ ] **Step 5: Re-run template test**

Run:

```bash
node tests/renderer/template.test.js
```

Expected: pass.

## Task 4: Full Verification

**Files:**
- No production edits unless failures reveal a bug.

- [ ] **Step 1: Run targeted tests**

Run:

```bash
node tests/electron/main/online/netease-client.test.js
node tests/renderer/player-store-online.test.js
node tests/renderer/template.test.js
```

Expected: all pass.

- [ ] **Step 2: Run full test suite**

Run:

```bash
npm test
```

Expected: all pass.

- [ ] **Step 3: Run build verification**

Run:

```bash
npm run build
```

Expected: pass.
