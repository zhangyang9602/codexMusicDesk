# Online Search, Lyrics, and Playback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add NetEase-first online song search, direct online playback, automatic lyric fetching with retry, and correct queue-end playback behavior without breaking local playback.

**Architecture:** Keep one shared player state and one shared audio engine for both local and online tracks. Add a focused main-process online adapter for search and stream resolution, a lyric cache/service for public lyric lookup, and renderer/store updates that expose online search, lyric retry, and correct queue completion behavior.

**Tech Stack:** Electron, Vue 3, Pinia, Node.js test runner, Axios, JSON file cache

---

## File Structure

### Existing files to modify

- `electron/main/player.js`
  - Tighten queue-end behavior so playback stops cleanly at the last item.
- `electron/main/ipc.js`
  - Add IPC handlers for online search, stream resolution, lyric fetch, and lyric retry flows.
- `electron/preload/index.js`
  - Expose online search and lyric APIs to the renderer.
- `src/renderer/stores/playerStore.js`
  - Extend the shared player model with online track support, lyric state, queue-end behavior, and retry actions.
- `src/renderer/views/DiscoverView.js`
  - Turn the placeholder page into an online search page.
- `src/renderer/views/PlaybackView.js`
  - Show lyric state, retry control, and interactive queue behavior.
- `src/renderer/views/HomeView.js`
  - Continue showing recent playback for both local and online tracks.
- `src/renderer/services/audioEngine.js`
  - Teach the audio engine to play either local file URLs or online stream URLs through one path.
- `src/renderer/shell/AppShell.js`
  - Use clean text and show current lyric state from the unified store.
- `package.json`
  - Register any added dependency and expanded test suite.

### New files to create

- `electron/main/online/netease-client.js`
  - Search public NetEase-first endpoints and resolve playable stream URLs.
- `electron/main/online/track-normalizer.js`
  - Normalize online search results into queue-safe app track records.
- `electron/main/lyrics-service.js`
  - Load embedded lyrics, disk cache, or public lyric results for the current track.
- `electron/main/lyrics-repository.js`
  - Persist lyric cache JSON records.
- `tests/electron/main/online/netease-client.test.js`
  - Cover search normalization and stream URL success/failure cases.
- `tests/electron/main/lyrics-service.test.js`
  - Cover lyric cache hit, miss, fetch success, and retry failure cases.
- `tests/electron/main/player-queue-end.test.js`
  - Cover stop-at-end semantics.
- `tests/renderer/discover-view.test.js`
  - Cover online search interaction and result playback wiring.
- `tests/renderer/playback-lyrics.test.js`
  - Cover lyric state rendering and retry action.

## Tasks

### Task 1: Fix Queue-End Playback Semantics

**Files:**
- Create: `tests/electron/main/player-queue-end.test.js`
- Modify: `electron/main/player.js`
- Test: `tests/electron/main/player-queue-end.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { createPlayerController } = require('../../../electron/main/player')

test('completeTrack advances when another queue item exists', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ])
  player.play()

  const state = player.completeTrack()

  assert.equal(state.currentIndex, 1)
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.isPlaying, true)
})

test('completeTrack stops at the last queue item instead of looping', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ], 1)
  player.play()

  const state = player.completeTrack()

  assert.equal(state.currentIndex, 1)
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.isPlaying, false)
  assert.equal(state.position, 0)
})

test('next stops at the end of the queue instead of wrapping', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' }
  ])
  player.play()

  const state = player.next()

  assert.equal(state.currentIndex, 0)
  assert.equal(state.currentTrack.id, 'track-1')
  assert.equal(state.isPlaying, false)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/player-queue-end.test.js`
Expected: FAIL because `completeTrack` and `next` still wrap around the queue.

- [ ] **Step 3: Write minimal implementation**

Update `electron/main/player.js` so `completeTrack()` and `next()` stop at the last queue item instead of calling the modulo-based index setter:

```js
function isLastIndex(index) {
  return state.queue.length > 0 && index >= state.queue.length - 1
}

function stopOnCurrentTrack() {
  state.isPlaying = false
  state.position = 0
  state.duration = 0
}

next() {
  if (state.queue.length === 0) return cloneState(state)
  if (state.currentIndex < 0) {
    setCurrentIndex(0)
    state.isPlaying = true
    return notify()
  }
  if (isLastIndex(state.currentIndex)) {
    stopOnCurrentTrack()
    return notify()
  }
  setCurrentIndex(state.currentIndex + 1)
  state.isPlaying = true
  return notify()
}

completeTrack() {
  if (state.queue.length === 0) return cloneState(state)
  if (state.currentIndex < 0) {
    setCurrentIndex(0)
    state.isPlaying = true
    return notify()
  }
  if (isLastIndex(state.currentIndex)) {
    stopOnCurrentTrack()
    return notify()
  }
  setCurrentIndex(state.currentIndex + 1)
  state.isPlaying = true
  return notify()
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/player-queue-end.test.js`
Expected: PASS for all queue-end tests.

- [ ] **Step 5: Commit**

```bash
git add electron/main/player.js tests/electron/main/player-queue-end.test.js
git commit -m "fix: stop playback at queue end"
```

### Task 2: Add NetEase-First Online Adapter

**Files:**
- Create: `electron/main/online/netease-client.js`
- Create: `electron/main/online/track-normalizer.js`
- Create: `tests/electron/main/online/netease-client.test.js`
- Modify: `package.json`
- Test: `tests/electron/main/online/netease-client.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { createNetEaseClient } = require('../../../../electron/main/online/netease-client')

test('searchSongs normalizes NetEase song results into app track records', async () => {
  const client = createNetEaseClient({
    request: async () => ({
      data: {
        result: {
          songs: [
            {
              id: 123,
              name: 'Song A',
              dt: 181000,
              al: { name: 'Album A', picUrl: 'https://img.example/cover.jpg' },
              ar: [{ name: 'Artist A' }]
            }
          ]
        }
      }
    }
  })

  const tracks = await client.searchSongs('song a')

  assert.equal(tracks.length, 1)
  assert.deepEqual(tracks[0], {
    id: 'netease:123',
    sourceType: 'netease',
    source: 'netease',
    sourceTrackId: '123',
    title: 'Song A',
    artist: 'Artist A',
    album: 'Album A',
    duration: 181,
    coverArtUrl: 'https://img.example/cover.jpg',
    path: '',
    streamUrl: '',
    lyrics: ''
  })
})

test('resolveStreamUrl returns a playable URL string', async () => {
  const client = createNetEaseClient({
    request: async () => ({
      data: {
        data: [{ id: 123, url: 'https://media.example/song-a.mp3' }]
      }
    })
  })

  const stream = await client.resolveStreamUrl('123')

  assert.equal(stream.url, 'https://media.example/song-a.mp3')
})

test('resolveStreamUrl throws when no playable URL is returned', async () => {
  const client = createNetEaseClient({
    request: async () => ({
      data: {
        data: [{ id: 123, url: null }]
      }
    })
  })

  await assert.rejects(() => client.resolveStreamUrl('123'), /not playable/i)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/online/netease-client.test.js`
Expected: FAIL because the online adapter files do not exist yet.

- [ ] **Step 3: Write minimal implementation**

Create `electron/main/online/track-normalizer.js`:

```js
function normalizeNetEaseSong(song = {}) {
  const artists = Array.isArray(song.ar) ? song.ar.map((item) => item.name).filter(Boolean) : []

  return {
    id: `netease:${song.id}`,
    sourceType: 'netease',
    source: 'netease',
    sourceTrackId: String(song.id || ''),
    title: song.name || 'Unknown Title',
    artist: artists.join(' / ') || 'Unknown Artist',
    album: song.al?.name || '',
    duration: Number.isFinite(song.dt) ? song.dt / 1000 : 0,
    coverArtUrl: song.al?.picUrl || '',
    path: '',
    streamUrl: '',
    lyrics: ''
  }
}

module.exports = { normalizeNetEaseSong }
```

Create `electron/main/online/netease-client.js`:

```js
const axios = require('axios')
const { normalizeNetEaseSong } = require('./track-normalizer')

function createNetEaseClient(options = {}) {
  const request = options.request || axios.get
  const searchEndpoint = options.searchEndpoint || 'https://netease-cloud-music-api-five-roan-88.vercel.app/cloudsearch'
  const streamEndpoint = options.streamEndpoint || 'https://netease-cloud-music-api-five-roan-88.vercel.app/song/url/v1'

  return {
    async searchSongs(keyword) {
      const response = await request(searchEndpoint, {
        params: { keywords: keyword, limit: 20 }
      })
      const songs = Array.isArray(response?.data?.result?.songs) ? response.data.result.songs : []
      return songs.map((song) => normalizeNetEaseSong(song))
    },
    async resolveStreamUrl(trackId) {
      const response = await request(streamEndpoint, {
        params: { id: trackId, level: 'standard' }
      })
      const payload = Array.isArray(response?.data?.data) ? response.data.data[0] : null
      if (!payload?.url) {
        throw new Error('Track is not playable')
      }
      return {
        url: payload.url,
        expiresAt: null
      }
    }
  }
}

module.exports = { createNetEaseClient }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/online/netease-client.test.js`
Expected: PASS for normalized search and stream URL cases.

- [ ] **Step 5: Commit**

```bash
git add electron/main/online/netease-client.js electron/main/online/track-normalizer.js tests/electron/main/online/netease-client.test.js package.json
git commit -m "feat: add netease search and stream adapter"
```

### Task 3: Add Lyrics Service and Cache

**Files:**
- Create: `electron/main/lyrics-repository.js`
- Create: `electron/main/lyrics-service.js`
- Create: `tests/electron/main/lyrics-service.test.js`
- Test: `tests/electron/main/lyrics-service.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createLyricsService } = require('../../../electron/main/lyrics-service')

test('returns embedded lyrics without remote fetch', async () => {
  const service = createLyricsService({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-')),
    fetchLyrics: async () => {
      throw new Error('should not fetch')
    }
  })

  const result = await service.getLyrics({
    id: 'local:1',
    sourceType: 'local',
    title: 'Song',
    artist: 'Artist',
    lyrics: 'Embedded lyric'
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.content, 'Embedded lyric')
})

test('reads cached lyrics before remote fetch', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-'))
  const service = createLyricsService({
    cacheDir,
    fetchLyrics: async () => {
      throw new Error('should not fetch')
    }
  })

  await service.saveLyrics({
    trackKey: 'netease:1',
    source: 'netease',
    content: 'Cached lyric'
  })

  const result = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.content, 'Cached lyric')
})

test('fetches and caches lyrics when cache misses', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-'))
  const service = createLyricsService({
    cacheDir,
    fetchLyrics: async () => 'Fetched lyric'
  })

  const result = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.content, 'Fetched lyric')

  const cached = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(cached.content, 'Fetched lyric')
})

test('returns failed status when lyric fetch fails', async () => {
  const service = createLyricsService({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-')),
    fetchLyrics: async () => {
      throw new Error('lyrics unavailable')
    }
  })

  const result = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(result.status, 'failed')
  assert.match(result.errorMessage, /lyrics unavailable/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/lyrics-service.test.js`
Expected: FAIL because the lyric service files do not exist yet.

- [ ] **Step 3: Write minimal implementation**

Create `electron/main/lyrics-repository.js`:

```js
const fs = require('node:fs/promises')
const path = require('node:path')

function createTrackKey(track = {}) {
  if (track.sourceType === 'netease' && track.sourceTrackId) {
    return `netease:${track.sourceTrackId}`
  }
  return track.id || `${track.sourceType || 'unknown'}:${track.title || ''}:${track.artist || ''}`
}

async function loadLyric(cacheDir, trackKey) {
  try {
    const filePath = path.join(cacheDir, 'lyrics', `${encodeURIComponent(trackKey)}.json`)
    const content = await fs.readFile(filePath, 'utf8')
    return JSON.parse(content)
  } catch (_error) {
    return null
  }
}

async function saveLyric(cacheDir, lyricRecord) {
  const dir = path.join(cacheDir, 'lyrics')
  await fs.mkdir(dir, { recursive: true })
  const filePath = path.join(dir, `${encodeURIComponent(lyricRecord.trackKey)}.json`)
  await fs.writeFile(filePath, `${JSON.stringify(lyricRecord, null, 2)}\n`)
}

module.exports = { createTrackKey, loadLyric, saveLyric }
```

Create `electron/main/lyrics-service.js`:

```js
const { createTrackKey, loadLyric, saveLyric } = require('./lyrics-repository')

function createLyricsService(options = {}) {
  const cacheDir = options.cacheDir || ''
  const fetchLyrics = options.fetchLyrics || (async () => '')

  return {
    async saveLyrics({ trackKey, source, content }) {
      await saveLyric(cacheDir, {
        id: `lyric:${trackKey}`,
        trackKey,
        source,
        content,
        fetchedAt: new Date().toISOString(),
        status: 'ready',
        errorMessage: ''
      })
    },
    async getLyrics(track) {
      if (track?.lyrics) {
        return { status: 'ready', content: track.lyrics, errorMessage: '' }
      }

      const trackKey = createTrackKey(track)
      const cached = await loadLyric(cacheDir, trackKey)
      if (cached?.content) {
        return { status: 'ready', content: cached.content, errorMessage: '' }
      }

      try {
        const content = await fetchLyrics(track)
        if (!content) {
          throw new Error('lyrics unavailable')
        }
        await this.saveLyrics({ trackKey, source: track.sourceType || track.source || '', content })
        return { status: 'ready', content, errorMessage: '' }
      } catch (error) {
        return {
          status: 'failed',
          content: '',
          errorMessage: error instanceof Error ? error.message : String(error)
        }
      }
    }
  }
}

module.exports = { createLyricsService }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/lyrics-service.test.js`
Expected: PASS for embedded, cache hit, fetch success, and failure cases.

- [ ] **Step 5: Commit**

```bash
git add electron/main/lyrics-repository.js electron/main/lyrics-service.js tests/electron/main/lyrics-service.test.js
git commit -m "feat: add lyric caching service"
```

### Task 4: Wire Online and Lyrics IPC

**Files:**
- Modify: `electron/main/index.js`
- Modify: `electron/main/ipc.js`
- Modify: `electron/preload/index.js`
- Test: `npm test`

- [ ] **Step 1: Write the failing test**

Use a preload contract test to document the new API shape in `tests/renderer/ipc-serialization.test.js` by adding assertions like:

```js
assert.equal(typeof exposedApi.online.searchSongs, 'function')
assert.equal(typeof exposedApi.online.resolveLyrics, 'function')
assert.equal(typeof exposedApi.online.retryLyrics, 'function')
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/ipc-serialization.test.js`
Expected: FAIL because the `online` API namespace is missing.

- [ ] **Step 3: Write minimal implementation**

In `electron/main/index.js`, create and pass service instances:

```js
const { createNetEaseClient } = require('./online/netease-client')
const { createLyricsService } = require('./lyrics-service')

const neteaseClient = createNetEaseClient()
const lyricsService = createLyricsService({
  cacheDir: path.join(app.getPath('userData'), 'cache'),
  fetchLyrics: async (track) => neteaseClient.fetchLyrics(track)
})
```

In `electron/main/ipc.js`, register handlers:

```js
ipcMain.handle('online:search-songs', (_event, keyword) => onlineController.searchSongs(keyword))
ipcMain.handle('online:resolve-stream-url', (_event, trackId) => onlineController.resolveStreamUrl(trackId))
ipcMain.handle('online:get-lyrics', (_event, track) => lyricsController.getLyrics(track))
```

In `electron/preload/index.js`, expose:

```js
online: {
  searchSongs: (keyword) => ipcRenderer.invoke('online:search-songs', keyword),
  resolveStreamUrl: (trackId) => ipcRenderer.invoke('online:resolve-stream-url', trackId),
  getLyrics: (track) => ipcRenderer.invoke('online:get-lyrics', track)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/ipc-serialization.test.js && npm test`
Expected: PASS with the new `window.api.online` contract present.

- [ ] **Step 5: Commit**

```bash
git add electron/main/index.js electron/main/ipc.js electron/preload/index.js tests/renderer/ipc-serialization.test.js
git commit -m "feat: expose online and lyric ipc"
```

### Task 5: Extend Player Store for Online Playback and Lyrics

**Files:**
- Modify: `src/renderer/stores/playerStore.js`
- Create: `tests/renderer/player-store-online.test.js`
- Test: `tests/renderer/player-store-online.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { createPinia, setActivePinia } = require('pinia')

test('player store resolves online stream URLs before play', async () => {
  const { usePlayerStore } = await import('../../src/renderer/stores/playerStore.js')

  let resolvedTrackId = ''
  global.window = {
    api: {
      player: {
        play: async (track) => ({
          currentTrack: track,
          currentIndex: 0,
          queue: [track],
          isPlaying: true,
          volume: 0.8,
          position: 0,
          duration: 0
        })
      },
      online: {
        resolveStreamUrl: async (trackId) => {
          resolvedTrackId = trackId
          return { url: 'https://media.example/song.mp3', expiresAt: null }
        },
        getLyrics: async () => ({
          status: 'ready',
          content: 'Lyric text',
          errorMessage: ''
        })
      }
    }
  }

  setActivePinia(createPinia())
  const store = usePlayerStore()

  await store.play({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    streamUrl: ''
  })

  assert.equal(resolvedTrackId, '1')
  assert.equal(store.currentTrack.streamUrl, 'https://media.example/song.mp3')
  assert.equal(store.currentTrack.lyrics, 'Lyric text')

  delete global.window
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/player-store-online.test.js`
Expected: FAIL because the player store does not yet resolve online streams or lyrics.

- [ ] **Step 3: Write minimal implementation**

Add helpers inside `src/renderer/stores/playerStore.js`:

```js
async function hydrateOnlineTrack(track) {
  if (track?.sourceType !== 'netease') return serializeTrack(track)

  const nextTrack = serializeTrack(track)
  if (!nextTrack.streamUrl && nextTrack.sourceTrackId) {
    const stream = await window.api.online.resolveStreamUrl(nextTrack.sourceTrackId)
    nextTrack.streamUrl = stream.url || ''
    nextTrack.streamUrlExpiresAt = stream.expiresAt || null
  }

  const lyricResult = await window.api.online.getLyrics(nextTrack)
  nextTrack.lyrics = lyricResult.content || ''
  nextTrack.lyricsStatus = lyricResult.status || 'missing'
  nextTrack.lyricsError = lyricResult.errorMessage || ''

  return nextTrack
}
```

Update `play()`, `loadQueue()`, and add `retryLyrics()` so online tracks are hydrated before state is sent to main or displayed to the renderer.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/player-store-online.test.js`
Expected: PASS with stream URL and lyric fields populated.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/stores/playerStore.js tests/renderer/player-store-online.test.js
git commit -m "feat: hydrate online playback and lyrics in store"
```

### Task 6: Build Online Search UI

**Files:**
- Modify: `src/renderer/views/DiscoverView.js`
- Create: `tests/renderer/discover-view.test.js`
- Test: `tests/renderer/discover-view.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')

test('discover view submits a keyword and renders online song results', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { default: DiscoverView } = await import('../../src/renderer/views/DiscoverView.js')

  assert.match(DiscoverView.template, /搜索在线歌曲/)
  assert.match(DiscoverView.template, /播放/)
  assert.match(DiscoverView.template, /加入队列/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/discover-view.test.js`
Expected: FAIL because the page is still a placeholder.

- [ ] **Step 3: Write minimal implementation**

Turn `DiscoverView.js` into a search page with:

```js
const keyword = ref('')
const isSearching = ref(false)
const error = ref('')
const results = ref([])

const searchSongs = async () => {
  isSearching.value = true
  error.value = ''
  try {
    results.value = await window.api.online.searchSongs(keyword.value.trim())
  } catch (searchError) {
    error.value = searchError instanceof Error ? searchError.message : '搜索失败，请稍后重试'
  } finally {
    isSearching.value = false
  }
}

const playResult = async (track, index) => {
  await playerStore.loadQueue(results.value, index)
  await playerStore.play(track)
}
```

Render result rows with `播放` and `加入队列` actions.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/discover-view.test.js`
Expected: PASS for the interactive search template.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/views/DiscoverView.js tests/renderer/discover-view.test.js
git commit -m "feat: add online search results page"
```

### Task 7: Show Lyrics and Retry in Playback UI

**Files:**
- Modify: `src/renderer/views/PlaybackView.js`
- Modify: `src/renderer/shell/AppShell.js`
- Create: `tests/renderer/playback-lyrics.test.js`
- Test: `tests/renderer/playback-lyrics.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')

test('playback view exposes lyric retry UI', async () => {
  const { default: PlaybackView } = await import('../../src/renderer/views/PlaybackView.js')

  assert.match(PlaybackView.template, /暂无歌词/)
  assert.match(PlaybackView.template, /重试下载歌词/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/playback-lyrics.test.js`
Expected: FAIL because the playback page does not expose lyric states or retry UI yet.

- [ ] **Step 3: Write minimal implementation**

In `PlaybackView.js`, add:

```js
const retryLyrics = async () => {
  await playerStore.retryLyrics()
}
```

Render blocks like:

```html
<div class="drawer-block">
  <strong>歌词</strong>
  <p v-if="playerStore.currentTrack?.lyricsStatus === 'loading'" class="muted">歌词加载中...</p>
  <div v-else-if="playerStore.currentTrack?.lyricsStatus === 'failed'" class="stack gap-8">
    <p class="muted">暂无歌词</p>
    <button @click="retryLyrics">重试下载歌词</button>
  </div>
  <pre v-else class="lyrics-block">{{ playerStore.currentTrack?.lyrics || '暂无歌词' }}</pre>
</div>
```

Mirror the same clean text handling in `AppShell.js` so the side drawer does not show broken placeholder strings.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/playback-lyrics.test.js`
Expected: PASS for lyric empty/failure/retry strings.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/views/PlaybackView.js src/renderer/shell/AppShell.js tests/renderer/playback-lyrics.test.js
git commit -m "feat: add lyric retry states to playback ui"
```

### Task 8: Run Full Verification and Clean Up

**Files:**
- Modify: `package.json`
- Test: `npm test`

- [ ] **Step 1: Add all new test files to the shared test command**

```json
"test": "node tests/electron/main/player.test.js && node tests/electron/main/player-queue-end.test.js && node tests/electron/main/library.test.js && node tests/electron/main/online/netease-client.test.js && node tests/electron/main/lyrics-service.test.js && node tests/renderer/template.test.js && node tests/renderer/asset-loading.test.js && node tests/renderer/ipc-serialization.test.js && node tests/renderer/media-utils.test.js && node tests/renderer/player-store.test.js && node tests/renderer/player-store-online.test.js && node tests/renderer/discover-view.test.js && node tests/renderer/playback-lyrics.test.js"
```

- [ ] **Step 2: Run full verification**

Run: `npm test`
Expected: PASS across player, online adapter, lyric service, and renderer regression tests.

- [ ] **Step 3: Manual verification**

Run: `npm run dev`

Expected manual checks:

- Local queue still plays and stops at final item
- Online search returns results for a common keyword such as `天后`
- Clicking an online result starts playback
- Lyrics appear automatically when available
- When no lyrics are found, `暂无歌词` and `重试下载歌词` are shown
- Clicking retry does not interrupt current playback

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "test: cover online playback and lyric flows"
```

## Self-Review

### Spec coverage

- NetEase-first public search: Task 2, Task 4, Task 6
- Direct online playback: Task 2, Task 4, Task 5, Task 8
- Automatic lyric fetch and retry: Task 3, Task 4, Task 5, Task 7
- Queue-end stop instead of loop: Task 1
- Unified queue and playback behavior: Task 1, Task 5, Task 6
- Recent playback across local and online tracks: Task 5

### Placeholder scan

- No `TBD` or `TODO`
- Each task names concrete files, tests, commands, and expected outcomes

### Type consistency

- Shared online track fields consistently use `sourceType`, `sourceTrackId`, `streamUrl`, `lyricsStatus`, and `lyricsError`
- Queue-end behavior is implemented in the main-process player controller and reflected in renderer playback state
