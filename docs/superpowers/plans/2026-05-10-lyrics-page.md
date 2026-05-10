# Lyrics Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move lyrics into a dedicated page opened from the playback cover, keep the bottom player bar visible, and add NetEase-style current-line highlighting with smooth scroll-follow behavior.

**Architecture:** Keep the lyric parsing and active-line math in one small renderer helper so both the playback page preview and the dedicated lyric page use the same data model. Put route/navigation logic in a tiny composable so the views stay thin. The dedicated lyric page owns its local scroll-follow behavior, while the shell continues to own persistent chrome and the bottom player bar.

**Tech Stack:** Vue 3, Vue Router, Pinia, existing renderer CSS, Node test runner.

---

### Task 1: Build the lyric line model

**Files:**
- Create: `src/renderer/utils/lyrics.js`
- Create: `tests/renderer/lyrics-utils.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadLyricsUtils() {
  return import(pathToFileURL(path.join(process.cwd(), 'src/renderer/utils/lyrics.js')).href)
}

test('parseLyrics keeps LRC timestamps and plain fallback lines', async () => {
  const { parseLyrics } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Intro\n[00:10.000]Verse\nPlain line')

  assert.deepEqual(lines, [
    { index: 0, timeMs: 0, text: 'Intro' },
    { index: 1, timeMs: 10000, text: 'Verse' },
    { index: 2, timeMs: null, text: 'Plain line' }
  ])
})

test('getActiveLyricIndex picks the last line at or before the current position', async () => {
  const { parseLyrics, getActiveLyricIndex } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Intro\n[00:10.000]Verse\n[00:20.000]Hook')

  assert.equal(getActiveLyricIndex(lines, 0), 0)
  assert.equal(getActiveLyricIndex(lines, 9.9), 0)
  assert.equal(getActiveLyricIndex(lines, 10), 1)
  assert.equal(getActiveLyricIndex(lines, 21), 2)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/renderer/lyrics-utils.test.js`

Expected: fail because `parseLyrics` and `getActiveLyricIndex` do not exist yet.

- [ ] **Step 3: Write the minimal implementation**

Implement `parseLyrics(rawLyrics)` and `getActiveLyricIndex(lines, positionSeconds)` in `src/renderer/utils/lyrics.js`. Keep it pure: no Vue imports, no store access, no DOM work. Support repeated LRC timestamps on one line by expanding them into separate line entries.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tests/renderer/lyrics-utils.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/utils/lyrics.js tests/renderer/lyrics-utils.test.js
git commit -m "feat: add lyric line parsing helpers"
```

---

### Task 2: Add the dedicated lyric page and navigation

**Files:**
- Create: `src/renderer/composables/useLyricsNavigation.js`
- Create: `src/renderer/views/LyricsView.js`
- Modify: `src/renderer/main.js`
- Modify: `src/renderer/shell/AppShell.js`
- Modify: `src/renderer/views/PlaybackView.js`
- Modify: `src/renderer/views/HomeView.js`
- Modify: `src/renderer/views/DiscoverView.js`
- Create: `tests/renderer/lyrics-navigation.test.js`
- Create: `tests/renderer/lyrics-view.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('lyrics navigation opens the lyric page after hydrating the selected track', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/composables/useLyricsNavigation.js')).href
  const { useLyricsNavigation } = await import(moduleUrl)

  let selectedTrack = null
  const router = { push: async (target) => target }
  const playerStore = {
    showLyricsForTrack: async (track) => {
      selectedTrack = track
      return track
    }
  }

  const { openLyricsForTrack } = useLyricsNavigation(playerStore, router)
  const target = { id: 'netease:1', title: 'Song', artist: 'Artist' }
  const route = await openLyricsForTrack(target)

  assert.equal(selectedTrack.id, 'netease:1')
  assert.equal(route, '/lyrics')
})
```

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('LyricsView template compiles', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  assert.match(LyricsView.template, /lyrics-page/)
  assert.match(LyricsView.template, /返回/)
  assert.match(LyricsView.template, /当前歌词/)
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run:
`node tests/renderer/lyrics-navigation.test.js`
`node tests/renderer/lyrics-view.test.js`

Expected: fail because the composable, route, and view do not exist yet.

- [ ] **Step 3: Write the minimal implementation**

Create `src/renderer/composables/useLyricsNavigation.js` with `openLyricsForTrack(track)` and `openCurrentLyrics()`. Use `playerStore.showLyricsForTrack(track)` first, then `router.push('/lyrics')`. Add a new `/lyrics` route in `src/renderer/main.js`. Create `src/renderer/views/LyricsView.js` as a full-page view that reads `playerStore.lyricsPanelTrack || playerStore.currentTrack`, renders the current track header, and uses the lyric line helper from Task 1. Update `src/renderer/shell/AppShell.js` so the old lyric block is removed from the right drawer and the cover button routes to the lyric page. Update `src/renderer/views/PlaybackView.js` so the main cover opens the lyric page and the old full lyric block becomes a compact teaser or CTA. Update the cover buttons in `src/renderer/views/HomeView.js` and `src/renderer/views/DiscoverView.js` so the same cover interaction also opens the lyric page.

- [ ] **Step 4: Run the tests to verify they pass**

Run:
`node tests/renderer/lyrics-navigation.test.js`
`node tests/renderer/lyrics-view.test.js`
`node tests/renderer/template.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/composables/useLyricsNavigation.js src/renderer/views/LyricsView.js src/renderer/main.js src/renderer/shell/AppShell.js src/renderer/views/PlaybackView.js src/renderer/views/HomeView.js src/renderer/views/DiscoverView.js tests/renderer/lyrics-navigation.test.js tests/renderer/lyrics-view.test.js
git commit -m "feat: add dedicated lyrics page"
```

---

### Task 3: Add NetEase-style scroll-follow behavior and polish the lyric page

**Files:**
- Modify: `src/renderer/views/LyricsView.js`
- Modify: `src/renderer/styles/app.css`
- Modify: `tests/renderer/template.test.js`
- Modify: `tests/renderer/playback-lyrics.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('LyricsView template exposes lyric list and active-line hooks', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  assert.match(LyricsView.template, /lyrics-page__list/)
  assert.match(LyricsView.template, /lyrics-page__line--active/)
  assert.match(LyricsView.template, /lyrics-page__back/)
})

test('PlaybackView template shows a lyrics teaser instead of the full lyric block', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/PlaybackView.js')).href
  const { default: PlaybackView } = await import(moduleUrl)

  assert.match(PlaybackView.template, /查看歌词/)
  assert.doesNotMatch(PlaybackView.template, /lyrics-block/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
`node tests/renderer/lyrics-view.test.js`
`node tests/renderer/playback-lyrics.test.js`

Expected: fail until the dedicated lyric page markup, teaser swap, and scroll-follow hooks exist.

- [ ] **Step 3: Write the minimal implementation**

In `LyricsView.js`, watch `playerStore.position`, derive `activeIndex` from the helper in Task 1, and scroll the active row into the vertical center with `scrollIntoView({ behavior: 'smooth', block: 'center' })`. Keep a short manual-scroll grace period so the page does not fight the user every frame. Add page-specific spacing, line dimming, and active-line emphasis in `src/renderer/styles/app.css`. Keep the dedicated lyric page full-height above the persistent bottom player bar.

- [ ] **Step 4: Run the tests to verify they pass**

Run:
`node tests/renderer/lyrics-view.test.js`
`node tests/renderer/playback-lyrics.test.js`
`npm test`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/views/LyricsView.js src/renderer/styles/app.css tests/renderer/template.test.js tests/renderer/playback-lyrics.test.js
git commit -m "feat: polish lyric follow behavior"
```

---

## Self-Review

**Spec coverage**

- Dedicated lyric page from the playback cover: Task 2
- Bottom player bar stays visible: Task 2 and Task 3
- NetEase-style current line highlighting: Task 1 and Task 3
- Smooth automatic scroll-follow: Task 3
- Plain-text lyric fallback: Task 1 and Task 2
- Keep playback/search/queue/audio behavior unchanged: all tasks stay renderer-only except route wiring

**Placeholder scan**

- No `TBD`
- No `TODO`
- No vague “handle edge cases”
- No missing file paths

**Type consistency**

- `parseLyrics(rawLyrics)` and `getActiveLyricIndex(lines, positionSeconds)` are the only helper APIs used across tasks
- `useLyricsNavigation(playerStore, router)` stays consistent between tests and component usage
- `/lyrics` is the only dedicated lyric route
