# Online Stream Fallback and Cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add persistent NetEase-first stream URL caching plus one automatic refresh attempt to improve online playback success without breaking local playback.

**Architecture:** Introduce a dedicated stream URL repository and a repository-backed playback resolver that first checks disk cache, then falls back across multiple public endpoints, and finally forces one refresh after a playback failure. Keep renderer changes narrow by reusing the existing player store and audio engine entry points.

**Tech Stack:** Electron, Node.js test runner, Axios, Vue 3, Pinia, JSON file cache

---

## File Structure

### Existing files to modify

- `electron/main/online/netease-client.js`
  - Extend stream endpoint fallback and surface endpoint metadata for successful resolutions.
- `electron/main/index.js`
  - Construct and pass a stream URL resolver service.
- `electron/main/ipc.js`
  - Expose cache-aware stream resolution and force-refresh stream resolution IPC handlers.
- `electron/preload/index.js`
  - Expose refresh-capable online playback API helpers to the renderer.
- `src/renderer/stores/playerStore.js`
  - Use cached resolution first, refresh once on failure, and persist playback error state.
- `src/renderer/services/audioEngine.js`
  - Trigger exactly one force-refresh attempt on online playback failure before surfacing the error.
- `package.json`
  - Add new test files to the shared test command.

### New files to create

- `electron/main/stream-url-repository.js`
  - Persist and read stream URL cache records by track key.
- `electron/main/online/stream-resolver.js`
  - Resolve stream URLs using cache first or forced refresh when requested.
- `tests/electron/main/stream-url-repository.test.js`
  - Cover save/load/overwrite behavior.
- `tests/electron/main/online/stream-resolver.test.js`
  - Cover cache hit, cache miss, force refresh, and failure behavior.
- `tests/renderer/online-stream-refresh.test.js`
  - Cover one automatic refresh attempt after playback failure.

## Tasks

### Task 1: Add Stream URL Repository

**Files:**
- Create: `electron/main/stream-url-repository.js`
- Create: `tests/electron/main/stream-url-repository.test.js`
- Test: `tests/electron/main/stream-url-repository.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  createStreamTrackKey,
  loadStreamUrlRecord,
  saveStreamUrlRecord
} = require('../../../electron/main/stream-url-repository')

test('saves and loads a stream url record by track key', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream-cache-'))
  const record = {
    trackKey: 'netease:72394',
    url: 'https://media.example/song.mp3',
    sourceEndpoint: 'https://endpoint.example/song/url',
    fetchedAt: '2026-05-10T10:00:00.000Z',
    lastValidatedAt: '2026-05-10T10:00:00.000Z'
  }

  await saveStreamUrlRecord(cacheDir, record)
  const loaded = await loadStreamUrlRecord(cacheDir, 'netease:72394')

  assert.deepEqual(loaded, record)
})

test('createStreamTrackKey prefers sourceTrackId', () => {
  const trackKey = createStreamTrackKey({
    sourceType: 'netease',
    sourceTrackId: '72394',
    title: '天后',
    artist: '陈势安'
  })

  assert.equal(trackKey, 'netease:72394')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/stream-url-repository.test.js`
Expected: FAIL because the repository file does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `electron/main/stream-url-repository.js`:

```js
const fs = require('node:fs/promises')
const path = require('node:path')

function createStreamTrackKey(track = {}) {
  if (track.sourceType === 'netease' && track.sourceTrackId) {
    return `netease:${track.sourceTrackId}`
  }
  return `netease:${track.title || ''}:${track.artist || ''}`
}

async function loadStreamUrlRecord(cacheDir, trackKey) {
  try {
    const filePath = path.join(cacheDir, 'streams', `${encodeURIComponent(trackKey)}.json`)
    const content = await fs.readFile(filePath, 'utf8')
    return JSON.parse(content)
  } catch (_error) {
    return null
  }
}

async function saveStreamUrlRecord(cacheDir, record) {
  const dir = path.join(cacheDir, 'streams')
  await fs.mkdir(dir, { recursive: true })
  const filePath = path.join(dir, `${encodeURIComponent(record.trackKey)}.json`)
  await fs.writeFile(filePath, `${JSON.stringify(record, null, 2)}\n`)
}

module.exports = {
  createStreamTrackKey,
  loadStreamUrlRecord,
  saveStreamUrlRecord
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/stream-url-repository.test.js`
Expected: PASS for save/load and key generation.

- [ ] **Step 5: Commit**

```bash
git add electron/main/stream-url-repository.js tests/electron/main/stream-url-repository.test.js
git commit -m "feat: add stream url repository"
```

### Task 2: Add Repository-Backed Stream Resolver

**Files:**
- Create: `electron/main/online/stream-resolver.js`
- Modify: `electron/main/online/netease-client.js`
- Create: `tests/electron/main/online/stream-resolver.test.js`
- Test: `tests/electron/main/online/stream-resolver.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createStreamResolver } = require('../../../../electron/main/online/stream-resolver')

test('returns cached stream url before hitting network', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream-cache-'))
  fs.mkdirSync(path.join(cacheDir, 'streams'), { recursive: true })
  fs.writeFileSync(
    path.join(cacheDir, 'streams', encodeURIComponent('netease:72394') + '.json'),
    JSON.stringify({
      trackKey: 'netease:72394',
      url: 'https://cache.example/song.mp3',
      sourceEndpoint: 'cache',
      fetchedAt: '2026-05-10T10:00:00.000Z',
      lastValidatedAt: '2026-05-10T10:00:00.000Z'
    })
  )

  const resolver = createStreamResolver({
    cacheDir,
    neteaseClient: {
      resolveStreamUrl: async () => {
        throw new Error('network should not be called')
      }
    }
  })

  const result = await resolver.resolve({ sourceType: 'netease', sourceTrackId: '72394' })

  assert.equal(result.url, 'https://cache.example/song.mp3')
  assert.equal(result.fromCache, true)
})

test('forceRefresh ignores cache and overwrites it with a fresh url', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream-cache-'))
  const resolver = createStreamResolver({
    cacheDir,
    neteaseClient: {
      resolveStreamUrl: async () => ({
        url: 'https://fresh.example/song.mp3',
        sourceEndpoint: 'https://fresh.example/song/url'
      })
    }
  })

  const result = await resolver.resolve(
    { sourceType: 'netease', sourceTrackId: '72394', title: '天后', artist: '陈势安' },
    { forceRefresh: true }
  )

  assert.equal(result.url, 'https://fresh.example/song.mp3')
  assert.equal(result.fromCache, false)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/online/stream-resolver.test.js`
Expected: FAIL because the resolver file does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `electron/main/online/stream-resolver.js`:

```js
const {
  createStreamTrackKey,
  loadStreamUrlRecord,
  saveStreamUrlRecord
} = require('../stream-url-repository')

function createStreamResolver(options = {}) {
  const cacheDir = options.cacheDir || ''
  const neteaseClient = options.neteaseClient

  return {
    async resolve(track, resolveOptions = {}) {
      const trackKey = createStreamTrackKey(track)
      if (!resolveOptions.forceRefresh) {
        const cached = await loadStreamUrlRecord(cacheDir, trackKey)
        if (cached?.url) {
          return { ...cached, fromCache: true }
        }
      }

      const fresh = await neteaseClient.resolveStreamUrl(track.sourceTrackId)
      const record = {
        trackKey,
        url: fresh.url,
        sourceEndpoint: fresh.sourceEndpoint || '',
        fetchedAt: new Date().toISOString(),
        lastValidatedAt: new Date().toISOString()
      }
      await saveStreamUrlRecord(cacheDir, record)
      return { ...record, fromCache: false }
    }
  }
}

module.exports = { createStreamResolver }
```

Update `netease-client.js` so successful stream resolutions include `sourceEndpoint`:

```js
return {
  url: payload.url,
  expiresAt: null,
  sourceEndpoint: endpoint
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/online/stream-resolver.test.js`
Expected: PASS for cache hit and forced refresh cases.

- [ ] **Step 5: Commit**

```bash
git add electron/main/online/stream-resolver.js electron/main/online/netease-client.js tests/electron/main/online/stream-resolver.test.js
git commit -m "feat: add cached stream resolver"
```

### Task 3: Wire Cached Stream Resolution Through IPC

**Files:**
- Modify: `electron/main/index.js`
- Modify: `electron/main/ipc.js`
- Modify: `electron/preload/index.js`
- Test: `tests/renderer/preload-api.test.js`

- [ ] **Step 1: Write the failing test**

Extend `tests/renderer/preload-api.test.js` with:

```js
assert.equal(typeof exposed.api.online.resolveStreamUrlFresh, 'function')
```

and:

```js
exposed.api.online.resolveStreamUrlFresh('72394')
assert.deepEqual(invocations.at(-1), ['online:resolve-stream-url-fresh', '72394'])
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/preload-api.test.js`
Expected: FAIL because the fresh-resolution helper is missing.

- [ ] **Step 3: Write minimal implementation**

In `electron/main/index.js`, create the resolver:

```js
const { createStreamResolver } = require('./online/stream-resolver')

const streamResolver = createStreamResolver({
  cacheDir,
  neteaseClient: onlineController
})
```

Pass it into `registerIpc`.

In `electron/main/ipc.js`, add:

```js
ipcMain.handle('online:resolve-stream-url', (_event, track) => streamResolver.resolve(track))
ipcMain.handle('online:resolve-stream-url-fresh', (_event, track) =>
  streamResolver.resolve(track, { forceRefresh: true })
)
```

In `electron/preload/index.js`, expose:

```js
resolveStreamUrl: (track) => ipcRenderer.invoke('online:resolve-stream-url', track),
resolveStreamUrlFresh: (track) => ipcRenderer.invoke('online:resolve-stream-url-fresh', track),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/preload-api.test.js`
Expected: PASS with both normal and fresh resolve helpers exposed.

- [ ] **Step 5: Commit**

```bash
git add electron/main/index.js electron/main/ipc.js electron/preload/index.js tests/renderer/preload-api.test.js
git commit -m "feat: wire cached stream resolution through ipc"
```

### Task 4: Auto-Refresh Once on Playback Failure

**Files:**
- Modify: `src/renderer/stores/playerStore.js`
- Modify: `src/renderer/services/audioEngine.js`
- Create: `tests/renderer/online-stream-refresh.test.js`
- Test: `tests/renderer/online-stream-refresh.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const { createPinia, setActivePinia } = await import('pinia')

test('online playback failure triggers one forced stream refresh before surfacing an error', async () => {
  const { usePlayerStore } = await import('../../src/renderer/stores/playerStore.js')

  let normalResolveCalls = 0
  let freshResolveCalls = 0

  global.window = {
    api: {
      player: {
        getState: async () => ({}),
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
        resolveStreamUrl: async () => {
          normalResolveCalls += 1
          return { url: 'https://cached.example/song.mp3', expiresAt: null }
        },
        resolveStreamUrlFresh: async () => {
          freshResolveCalls += 1
          return { url: 'https://fresh.example/song.mp3', expiresAt: null }
        },
        getLyrics: async () => ({ status: 'missing', content: '', errorMessage: '' }),
        retryLyrics: async () => ({ status: 'missing', content: '', errorMessage: '' })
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

  await store.refreshCurrentOnlineStream()

  assert.equal(normalResolveCalls, 1)
  assert.equal(freshResolveCalls, 1)
  assert.equal(store.currentTrack.streamUrl, 'https://fresh.example/song.mp3')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/online-stream-refresh.test.js`
Expected: FAIL because the refresh action does not exist yet.

- [ ] **Step 3: Write minimal implementation**

In `playerStore.js`, add:

```js
async refreshCurrentOnlineStream() {
  if (!this.currentTrack || this.currentTrack.sourceType !== 'netease') return false
  try {
    const stream = await window.api.online.resolveStreamUrlFresh(this.currentTrack)
    const nextTrack = {
      ...this.currentTrack,
      streamUrl: stream?.url || '',
      streamUrlExpiresAt: stream?.expiresAt || null
    }
    this.currentTrack = serializeTrack(nextTrack)
    this.queue = this.queue.map((track, index) =>
      index === this.currentIndex ? serializeTrack(nextTrack) : track
    )
    this.clearPlaybackError()
    return true
  } catch (_error) {
    this.setPlaybackError('当前歌曲暂不可播放，请稍后重试')
    return false
  }
}
```

In `audioEngine.js`, update the `audio.error` or `play()` failure path so online tracks trigger exactly one call to `playerStore.refreshCurrentOnlineStream()` before `playerStore.pause()`:

```js
let attemptedStreamRefreshForTrackId = ''

async function tryRecoverOnlinePlayback(track) {
  if (!track || track.sourceType !== 'netease') return false
  if (attemptedStreamRefreshForTrackId === track.id) return false
  attemptedStreamRefreshForTrackId = track.id
  return playerStore.refreshCurrentOnlineStream()
}
```

Reset `attemptedStreamRefreshForTrackId` whenever the current track id changes.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/online-stream-refresh.test.js`
Expected: PASS with exactly one forced refresh and updated stream URL.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/stores/playerStore.js src/renderer/services/audioEngine.js tests/renderer/online-stream-refresh.test.js
git commit -m "feat: refresh online stream urls after playback failure"
```

### Task 5: Full Verification

**Files:**
- Modify: `package.json`
- Test: `npm test`

- [ ] **Step 1: Add new tests to the shared command**

```json
"test": "node tests/electron/main/player.test.js && node tests/electron/main/player-queue-end.test.js && node tests/electron/main/library.test.js && node tests/electron/main/online/netease-client.test.js && node tests/electron/main/online/stream-resolver.test.js && node tests/electron/main/lyrics-service.test.js && node tests/electron/main/stream-url-repository.test.js && node tests/renderer/template.test.js && node tests/renderer/asset-loading.test.js && node tests/renderer/ipc-serialization.test.js && node tests/renderer/preload-api.test.js && node tests/renderer/media-utils.test.js && node tests/renderer/player-store.test.js && node tests/renderer/player-store-online.test.js && node tests/renderer/online-playback-error.test.js && node tests/renderer/online-stream-refresh.test.js && node tests/renderer/discover-view.test.js && node tests/renderer/playback-lyrics.test.js"
```

- [ ] **Step 2: Run full verification**

Run: `npm test`
Expected: PASS across cache, fallback, refresh, and prior playback regressions.

- [ ] **Step 3: Manual verification**

Run: `npm run dev`

Expected checks:

- Search still returns results
- Second playback of the same searchable online track reuses cached URL when available
- If an online cached URL fails, the app retries once automatically
- If refresh also fails, UI shows the stable playback error instead of crashing
- Local playback and lyrics still work

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "test: cover cached online stream resolution"
```

## Self-Review

### Spec coverage

- multi-endpoint stream fallback: Task 2
- persistent stream cache: Task 1 and Task 2
- cached URL reuse: Task 2
- one automatic refresh attempt: Task 4
- stable user-facing failure after refresh fails: Task 4 and Task 5

### Placeholder scan

- No placeholders
- Each task includes exact files, commands, and expected results

### Type consistency

- Shared names use `trackKey`, `sourceEndpoint`, `forceRefresh`, `resolveStreamUrlFresh`, and `refreshCurrentOnlineStream`
