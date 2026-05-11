# Local Lyrics Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local lyrics alignment pipeline that generates, caches, and renders token-level timing so lyrics can follow playback at sub-line granularity.

**Architecture:** Keep lyric fetch and raw lyric storage unchanged. Add a main-process alignment service plus on-disk cache, then teach the renderer to prefer aligned tokens and fall back to the existing line-level progress logic when alignment is missing. Playback should never block on alignment.

**Tech Stack:** Electron main process, Node `fs`/`path`, current Vue 3 renderer, current test runner (`node:test`), existing Pinia store and audio engine.

---

### Task 1: Define the alignment data model and cache helpers

**Files:**
- Create: `electron/main/lyrics-alignment-repository.js`
- Modify: `electron/main/lyrics-repository.js`
- Test: `tests/electron/main/lyrics-alignment-repository.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createAlignmentRepository } = require('../../../electron/main/lyrics-alignment-repository')

test('saves and loads alignment payloads by cache key', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-cache-'))
  const repo = createAlignmentRepository(cacheDir)

  await repo.saveAlignment('track-a', {
    trackKey: 'track-a',
    lyricHash: 'lyric-1',
    audioHash: 'audio-1',
    tokens: [{ index: 0, text: 'Hello', kind: 'word', startMs: 0, endMs: 250, confidence: 0.98 }]
  })

  const loaded = await repo.loadAlignment('track-a')
  assert.equal(loaded.trackKey, 'track-a')
  assert.equal(loaded.tokens[0].text, 'Hello')
})

test('rejects stale alignment when lyric or audio hash changes', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-cache-'))
  const repo = createAlignmentRepository(cacheDir)

  await repo.saveAlignment('track-a', {
    trackKey: 'track-a',
    lyricHash: 'lyric-1',
    audioHash: 'audio-1',
    tokens: []
  })

  const loaded = await repo.loadAlignment('track-a', { lyricHash: 'lyric-2', audioHash: 'audio-1' })
  assert.equal(loaded, null)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/lyrics-alignment-repository.test.js`
Expected: FAIL because `createAlignmentRepository` does not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
const fs = require('node:fs/promises')
const path = require('node:path')

function createAlignmentRepository(cacheDir = '') {
  const dir = path.join(cacheDir, 'lyrics-alignment')

  async function ensureDir() {
    await fs.mkdir(dir, { recursive: true })
  }

  async function saveAlignment(trackKey, payload) {
    await ensureDir()
    await fs.writeFile(path.join(dir, `${encodeURIComponent(trackKey)}.json`), JSON.stringify(payload, null, 2))
  }

  async function loadAlignment(trackKey, fingerprints = {}) {
    try {
      const raw = await fs.readFile(path.join(dir, `${encodeURIComponent(trackKey)}.json`), 'utf8')
      const payload = JSON.parse(raw)
      if (fingerprints.lyricHash && payload.lyricHash !== fingerprints.lyricHash) return null
      if (fingerprints.audioHash && payload.audioHash !== fingerprints.audioHash) return null
      return payload
    } catch {
      return null
    }
  }

  return { saveAlignment, loadAlignment }
}

module.exports = { createAlignmentRepository }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/lyrics-alignment-repository.test.js`
Expected: PASS.

### Task 2: Add the main-process alignment service and IPC hook

**Files:**
- Create: `electron/main/lyrics-alignment-service.js`
- Modify: `electron/main/index.js`
- Modify: `electron/preload/index.js`
- Test: `tests/electron/main/lyrics-alignment-service.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createLyricsAlignmentService } = require('../../../electron/main/lyrics-alignment-service')

test('returns cached alignment before recomputing', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-service-'))
  const service = createLyricsAlignmentService({
    cacheDir,
    analyzeAudio: async () => ({ audioHash: 'audio-1', durationMs: 2000, peaks: [0, 500, 1000, 1500] })
  })

  await service.saveAlignment({
    trackKey: 'track-a',
    lyricHash: 'lyric-1',
    audioHash: 'audio-1',
    tokens: [{ index: 0, text: 'Hi', kind: 'word', startMs: 0, endMs: 120, confidence: 0.99 }]
  })

  const result = await service.getAlignment({
    id: 'track-a',
    lyrics: 'Hi',
    path: '/music/track-a.mp3'
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.tokens[0].text, 'Hi')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/lyrics-alignment-service.test.js`
Expected: FAIL because `createLyricsAlignmentService` does not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { createAlignmentRepository } = require('./lyrics-alignment-repository')

function hashText(value = '') {
  return crypto.createHash('sha1').update(String(value)).digest('hex')
}

function tokenizeLyrics(text = '') {
  const tokens = []
  const source = String(text)
  let index = 0
  for (const char of source) {
    const kind = /\s/.test(char) ? 'space' : (/^[\p{P}\p{S}]$/u.test(char) ? 'punctuation' : (/[\u3400-\u9fff]/u.test(char) ? 'char' : 'word'))
    if (kind === 'space') continue
    tokens.push({ index: index++, text: char, kind, startMs: null, endMs: null, confidence: 0 })
  }
  return tokens
}

function createLyricsAlignmentService(options = {}) {
  const repository = createAlignmentRepository(options.cacheDir || '')
  const analyzeAudio = options.analyzeAudio || (async () => null)

  return {
    async saveAlignment(payload) {
      await repository.saveAlignment(payload.trackKey, payload)
    },
    async getAlignment(track) {
      const trackKey = track?.id || ''
      const lyricHash = hashText(track?.lyrics || '')
      const audioHash = hashText(track?.path || track?.streamUrl || '')
      const cached = await repository.loadAlignment(trackKey, { lyricHash, audioHash })
      if (cached) return { status: 'ready', ...cached }

      if (!track?.lyrics || !track?.path) {
        return { status: 'missing', tokens: [], trackKey, lyricHash, audioHash }
      }

      const audio = await analyzeAudio(track)
      if (!audio) {
        return { status: 'missing', tokens: [], trackKey, lyricHash, audioHash }
      }

      const tokens = tokenizeLyrics(track.lyrics)
      const duration = Math.max(audio.durationMs || 1, 1)
      const step = tokens.length > 0 ? duration / tokens.length : duration
      const aligned = {
        trackKey,
        lyricHash,
        audioHash,
        tokens: tokens.map((token, i) => ({
          ...token,
          startMs: Math.round(i * step),
          endMs: Math.round((i + 1) * step),
          confidence: 0.5
        }))
      }
      await repository.saveAlignment(trackKey, aligned)
      return { status: 'ready', ...aligned }
    }
  }
}

module.exports = { createLyricsAlignmentService }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/lyrics-alignment-service.test.js`
Expected: PASS.

### Task 3: Teach the renderer lyric utilities to consume token timing

**Files:**
- Modify: `src/renderer/utils/lyrics.js`
- Test: `tests/renderer/lyrics-utils.test.js`

- [ ] **Step 1: Write the failing test**

```js
test('getLyricTokens prefers aligned token timing when available', async () => {
  const { getLyricTokens } = await loadLyricsUtils()
  const line = { index: 0, timeMs: 0, text: 'Hello world' }
  const alignment = {
    tokens: [
      { index: 0, text: 'Hello', kind: 'word', startMs: 0, endMs: 400, confidence: 1 },
      { index: 1, text: 'world', kind: 'word', startMs: 400, endMs: 800, confidence: 1 }
    ]
  }

  assert.deepEqual(getLyricTokens(line, alignment), alignment.tokens)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/lyrics-utils.test.js`
Expected: FAIL because `getLyricTokens` does not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
export function getLyricTokens(line, alignment) {
  if (alignment?.tokens?.length) return alignment.tokens
  return getLyricLineCharacters([line], line.index, line.timeMs / 1000)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/lyrics-utils.test.js`
Expected: PASS.

### Task 4: Render aligned tokens in the lyric page and keep the fallback path

**Files:**
- Modify: `src/renderer/views/LyricsView.js`
- Modify: `src/renderer/styles/app.css`
- Test: `tests/renderer/lyrics-view.test.js`

- [ ] **Step 1: Write the failing test**

```js
test('LyricsView renders token timing markup when alignment exists', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)
  assert.match(LyricsView.template, /lyrics-page__token/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/lyrics-view.test.js`
Expected: FAIL because the template does not render token markup yet.

- [ ] **Step 3: Write minimal implementation**

```vue
<span
  v-for="token in getLineTokens(line)"
  :key="token.index"
  class="lyrics-page__token"
  :class="{ 'lyrics-page__token--sung': token.startMs !== null && playerStore.position * 1000 >= token.endMs }"
  :style="{ '--token-progress': token.startMs === null ? '0%' : `${Math.min(Math.max((playerStore.position * 1000 - token.startMs) / Math.max(token.endMs - token.startMs, 1), 0), 1) * 100}%` }"
>{{ token.text }}</span>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/lyrics-view.test.js`
Expected: PASS.

### Task 5: Trigger background alignment from the player store

**Files:**
- Modify: `src/renderer/stores/playerStore.js`
- Modify: `src/renderer/services/audioEngine.js`
- Test: `tests/renderer/player-store-lyrics-alignment.test.js`

- [ ] **Step 1: Write the failing test**

```js
test('player store requests lyric alignment after lyrics hydrate', async () => {
  const store = createStore()
  await store.showLyricsForTrack({ id: 'track-a', lyrics: 'Hello', path: '/music/a.mp3' })
  assert.equal(window.api.lyrics.align.calls.length, 1)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/player-store-lyrics-alignment.test.js`
Expected: FAIL because the store does not call alignment yet.

- [ ] **Step 3: Write minimal implementation**

```js
async function hydrateLyrics(track, retry = false) {
  // existing code...
  const result = { ... }
  if (result?.status === 'ready' && result?.lyrics) {
    queueMicrotask(() => window.api.lyrics.align(result))
  }
  return result
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/player-store-lyrics-alignment.test.js`
Expected: PASS.

### Task 6: Add verification coverage for fallback behavior and cache invalidation

**Files:**
- Modify: `tests/renderer/playback-lyrics.test.js`
- Modify: `tests/electron/main/lyrics-service.test.js`

- [ ] **Step 1: Write the failing test**

```js
test('line-level highlighting still works when alignment is missing', async () => {
  const { parseLyrics, getActiveLyricIndex } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Intro\n[00:10.000]Verse')
  assert.equal(getActiveLyricIndex(lines, 5), 0)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/playback-lyrics.test.js`
Expected: FAIL only if fallback behavior regressed.

- [ ] **Step 3: Write minimal implementation**

No new production code should be needed if the previous tasks preserve the existing line fallback. Adjust only if the tests reveal a regression.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/playback-lyrics.test.js`
Expected: PASS.

### Task 7: Run the targeted test set and clean up any regressions

**Files:**
- Modify: only files touched by the tasks above

- [ ] **Step 1: Run the focused suite**

Run:
`node tests/electron/main/lyrics-alignment-repository.test.js && node tests/electron/main/lyrics-alignment-service.test.js && node tests/renderer/lyrics-utils.test.js && node tests/renderer/lyrics-view.test.js && node tests/renderer/player-store-lyrics-alignment.test.js && node tests/renderer/playback-lyrics.test.js`

Expected: all commands exit 0.

- [ ] **Step 2: Fix any failing assertion**

Use the failing assertion text to update only the affected file. Do not widen the scope unless the failure shows a structural issue.

- [ ] **Step 3: Re-run the same focused suite**

Run the same command again.
Expected: all commands exit 0.
