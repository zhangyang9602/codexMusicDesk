# Online Track Download Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local download pipeline for online tracks that writes playable audio files to disk, exposes progress in the UI, and makes completed downloads show up in the local library.

**Architecture:** Keep streaming playback unchanged. Add a main-process download service and persistence layer, wire IPC/preload for start/status/cancel, then expose download actions in the renderer and trigger a library index update after completion. Completed downloads should become ordinary local tracks in the cached library list.

**Tech Stack:** Electron main process, Node `fs`/`path`, existing Vue 3 renderer, existing Pinia stores, current `node:test` suite.

---

### Task 1: Define download records and persistence helpers

**Files:**
- Create: `electron/main/download-repository.js`
- Test: `tests/electron/main/download-repository.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createDownloadRepository } = require('../../../electron/main/download-repository')

test('saves and loads completed download records by track key', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-cache-'))
  const repo = createDownloadRepository(cacheDir)

  await repo.saveDownloadedTrack({
    trackKey: 'netease:72394',
    downloadPath: 'C:/Music/Artist - Song.mp3',
    fileName: 'Artist - Song.mp3',
    sourceTrackId: '72394',
    title: 'Song',
    artist: 'Artist',
    album: 'Album',
    downloadedAt: '2026-05-10T00:00:00.000Z'
  })

  const loaded = await repo.loadDownloadedTrack('netease:72394')
  assert.equal(loaded.fileName, 'Artist - Song.mp3')
  assert.equal(loaded.title, 'Song')
})

test('stores and clears active download jobs', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-cache-'))
  const repo = createDownloadRepository(cacheDir)

  await repo.saveDownloadJob({
    id: 'job-1',
    trackKey: 'netease:72394',
    status: 'downloading',
    outputPath: 'C:/Music/Artist - Song.mp3',
    bytesWritten: 42,
    contentLength: 100
  })

  const active = await repo.loadDownloadJob('job-1')
  assert.equal(active.status, 'downloading')

  await repo.clearDownloadJob('job-1')
  assert.equal(await repo.loadDownloadJob('job-1'), null)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/download-repository.test.js`
Expected: FAIL because `createDownloadRepository` does not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
const fs = require('node:fs/promises')
const path = require('node:path')

function createDownloadRepository(cacheDir = '') {
  const downloadsDir = path.join(cacheDir, 'downloads')
  const jobsDir = path.join(downloadsDir, 'jobs')
  const recordsDir = path.join(downloadsDir, 'records')

  async function ensureDirs() {
    await fs.mkdir(jobsDir, { recursive: true })
    await fs.mkdir(recordsDir, { recursive: true })
  }

  function jobPath(id) {
    return path.join(jobsDir, `${encodeURIComponent(id)}.json`)
  }

  function recordPath(trackKey) {
    return path.join(recordsDir, `${encodeURIComponent(trackKey)}.json`)
  }

  async function saveDownloadJob(job) {
    await ensureDirs()
    await fs.writeFile(jobPath(job.id), `${JSON.stringify(job, null, 2)}\n`)
  }

  async function loadDownloadJob(id) {
    try {
      const raw = await fs.readFile(jobPath(id), 'utf8')
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  async function clearDownloadJob(id) {
    try {
      await fs.unlink(jobPath(id))
    } catch {}
  }

  async function saveDownloadedTrack(record) {
    await ensureDirs()
    await fs.writeFile(recordPath(record.trackKey), `${JSON.stringify(record, null, 2)}\n`)
  }

  async function loadDownloadedTrack(trackKey) {
    try {
      const raw = await fs.readFile(recordPath(trackKey), 'utf8')
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  return {
    saveDownloadJob,
    loadDownloadJob,
    clearDownloadJob,
    saveDownloadedTrack,
    loadDownloadedTrack
  }
}

module.exports = { createDownloadRepository }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/download-repository.test.js`
Expected: PASS.

### Task 2: Add the main-process download service

**Files:**
- Create: `electron/main/download-service.js`
- Modify: `electron/main/index.js`
- Test: `tests/electron/main/download-service.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createDownloadService } = require('../../../electron/main/download-service')

test('downloads a stream to a local file and records completion', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-service-'))
  const service = createDownloadService({
    cacheDir,
    libraryCacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'download-library-')),
    resolveStreamUrl: async () => ({ url: 'https://media.example/song.mp3' }),
    fetchStream: async () => Buffer.from('audio-bytes'),
    onLibraryRefresh: async () => undefined
  })

  const result = await service.downloadTrack({
    id: 'netease:72394',
    sourceType: 'netease',
    sourceTrackId: '72394',
    title: 'Song',
    artist: 'Artist'
  })

  assert.equal(result.status, 'ready')
  assert.equal(fs.readFileSync(result.downloadPath, 'utf8'), 'audio-bytes')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/download-service.test.js`
Expected: FAIL because `createDownloadService` does not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { createTrackKey } = require('./lyrics-repository')
const { createDownloadRepository } = require('./download-repository')
const { loadLibraryIndex, saveLibraryIndex } = require('./library-repository')

function sanitizeName(value = '') {
  return String(value)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildFileName(track = {}, extension = '.mp3') {
  const artist = sanitizeName(track.artist || '')
  const title = sanitizeName(track.title || '')
  const baseName = artist && title ? `${artist} - ${title}` : title || `track-${String(track.id || '').slice(-8)}`
  return `${baseName}${extension}`
}

async function upsertDownloadedTrackIntoLibrary(cacheDir, track) {
  const index = await loadLibraryIndex(cacheDir)
  index.tracks[track.path] = track
  await saveLibraryIndex(cacheDir, index)
}

function createDownloadService(options = {}) {
  const cacheDir = options.cacheDir || ''
  const libraryCacheDir = options.libraryCacheDir || ''
  const repository = createDownloadRepository(cacheDir)
  const resolveStreamUrl = options.resolveStreamUrl || (async () => null)
  const fetchStream = options.fetchStream || (async () => Buffer.from(''))
  const onLibraryRefresh = options.onLibraryRefresh || (async () => undefined)
  const downloadsDir = options.downloadsDir || path.join(cacheDir, 'downloads', 'files')
  const activeJobs = new Map()

  async function ensureDownloadsDir() {
    await fs.mkdir(downloadsDir, { recursive: true })
  }

  async function recordStatus(jobId, patch) {
    const current = (await repository.loadDownloadJob(jobId)) || {}
    const next = { ...current, ...patch }
    await repository.saveDownloadJob(next)
    return next
  }

  return {
    async downloadTrack(track = {}) {
      const trackKey = createTrackKey(track)
      const existing = await repository.loadDownloadedTrack(trackKey)
      if (existing?.downloadPath) {
        return { status: 'ready', ...existing }
      }

      const jobId = `download:${trackKey}`
      const job = {
        id: jobId,
        trackKey,
        track,
        status: 'downloading',
        outputPath: '',
        bytesWritten: 0,
        contentLength: 0,
        startedAt: new Date().toISOString(),
        finishedAt: '',
        errorMessage: ''
      }
      activeJobs.set(jobId, { aborted: false })
      await repository.saveDownloadJob(job)

      try {
        await ensureDownloadsDir()
        const stream = await resolveStreamUrl(track)
        if (!stream?.url) {
          throw new Error('stream unavailable')
        }

        const fileName = buildFileName(track, '.mp3')
        const downloadPath = path.join(downloadsDir, fileName)
        const bytes = await fetchStream(stream.url, track)
        await fs.writeFile(downloadPath, bytes)

        const record = {
          trackKey,
          downloadPath,
          fileName,
          sourceTrackId: track.sourceTrackId || '',
          title: track.title || '',
          artist: track.artist || '',
          album: track.album || '',
          downloadedAt: new Date().toISOString()
        }
        await repository.saveDownloadedTrack(record)

        if (libraryCacheDir) {
          await upsertDownloadedTrackIntoLibrary(libraryCacheDir, {
            id: `local:${crypto.createHash('sha1').update(downloadPath).digest('hex')}`,
            sourceType: 'local',
            source: 'local',
            path: downloadPath,
            fileName,
            title: track.title || '',
            artist: track.artist || '',
            album: track.album || '',
            lyrics: track.lyrics || '',
            lyricsStatus: track.lyricsStatus || 'idle',
            lyricsError: ''
          })
        }

        await recordStatus(jobId, {
          status: 'ready',
          outputPath: downloadPath,
          bytesWritten: bytes.length || 0,
          finishedAt: new Date().toISOString(),
          errorMessage: ''
        })
        await repository.clearDownloadJob(jobId)
        await onLibraryRefresh(downloadsDir)
        activeJobs.delete(jobId)
        return { status: 'ready', ...record }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        await recordStatus(jobId, {
          status: 'failed',
          errorMessage,
          finishedAt: new Date().toISOString()
        })
        activeJobs.delete(jobId)
        return { status: 'failed', trackKey, errorMessage }
      }
    },
    async getStatus(trackKey) {
      return repository.loadDownloadedTrack(trackKey)
    },
    async cancel(jobId) {
      if (activeJobs.has(jobId)) {
        activeJobs.delete(jobId)
        await recordStatus(jobId, {
          status: 'canceled',
          errorMessage: 'download canceled',
          finishedAt: new Date().toISOString()
        })
        await repository.clearDownloadJob(jobId)
        return { status: 'canceled' }
      }
      return { status: 'missing' }
    }
  }
}

module.exports = { createDownloadService }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/download-service.test.js`
Expected: PASS.

### Task 3: Wire IPC and preload APIs

**Files:**
- Modify: `electron/main/ipc.js`
- Modify: `electron/main/index.js`
- Modify: `electron/preload/index.js`
- Test: `tests/renderer/preload-api.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')

test('preload exposes download helpers', () => {
  const exposed = {}
  const invocations = []
  const originalLoad = Module._load

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'electron') {
      return {
        contextBridge: {
          exposeInMainWorld: (name, value) => {
            exposed[name] = value
          }
        },
        ipcRenderer: {
          invoke: (...args) => {
            invocations.push(args)
            return Promise.resolve(null)
          },
          on: () => undefined,
          removeListener: () => undefined
        }
      }
    }
    return originalLoad(request, parent, isMain)
  }

  delete require.cache[require.resolve('../../../electron/preload/index.js')]
  require('../../../electron/preload/index.js')
  Module._load = originalLoad

  assert.equal(typeof exposed.api.download.start, 'function')
  assert.equal(typeof exposed.api.download.status, 'function')
  assert.equal(typeof exposed.api.download.cancel, 'function')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/preload-api.test.js`
Expected: FAIL because `api.download` does not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
// electron/main/ipc.js
ipcMain.handle('download:start', (_event, track) => downloadController.downloadTrack(track))
ipcMain.handle('download:status', (_event, trackKey) => downloadController.getStatus(trackKey))
ipcMain.handle('download:cancel', (_event, jobId) => downloadController.cancel(jobId))

// electron/preload/index.js
download: {
  start: (track) => ipcRenderer.invoke('download:start', track),
  status: (trackKey) => ipcRenderer.invoke('download:status', trackKey),
  cancel: (jobId) => ipcRenderer.invoke('download:cancel', jobId)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/preload-api.test.js`
Expected: PASS.

### Task 4: Expose download state in the player store

**Files:**
- Modify: `src/renderer/stores/playerStore.js`
- Test: `tests/renderer/player-store-downloads.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadPlayerStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/playerStore.js')).href
  return import(moduleUrl)
}

test('player store can start a download for the current online track', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let startedTrack = null
  global.window = {
    api: {
      player: { getState: async () => ({}) },
      online: {
        resolveStreamUrl: async () => ({ url: 'https://media.example/song.mp3' }),
        getLyrics: async () => ({ status: 'ready', content: '', errorMessage: '' }),
        retryLyrics: async () => ({ status: 'ready', content: '', errorMessage: '' })
      },
      download: {
        start: async (track) => {
          startedTrack = track
          return { status: 'ready', downloadPath: 'C:/Music/Song.mp3' }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.currentTrack = { id: 'netease:1', sourceType: 'netease', sourceTrackId: '1', title: 'Song', artist: 'Artist' }

  await store.downloadCurrentTrack()

  assert.equal(startedTrack.id, 'netease:1')
  assert.equal(store.currentTrack.downloadStatus, 'ready')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/player-store-downloads.test.js`
Expected: FAIL because download actions and status do not exist yet.

- [ ] **Step 3: Write minimal implementation**

```js
// add fields in serializeTrack / mergeTrackState
downloadStatus: track.downloadStatus || 'idle',
downloadError: track.downloadError || '',
downloadPath: track.downloadPath || '',

// add action
async downloadCurrentTrack() {
  if (!this.currentTrack) return null
  const result = await window.api.download.start(this.currentTrack)
  this.currentTrack = serializeTrack({
    ...this.currentTrack,
    downloadStatus: result?.status || 'failed',
    downloadError: result?.errorMessage || '',
    downloadPath: result?.downloadPath || ''
  })
  return result
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/player-store-downloads.test.js`
Expected: PASS.

### Task 5: Add download buttons to search results and playback

**Files:**
- Modify: `src/renderer/views/DiscoverView.js`
- Modify: `src/renderer/views/PlaybackView.js`
- Test: `tests/renderer/download-ui.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadView(viewPath) {
  return import(pathToFileURL(path.join(process.cwd(), viewPath)).href)
}

test('discover and playback templates expose download actions', async () => {
  const { default: DiscoverView } = await loadView('src/renderer/views/DiscoverView.js')
  const { default: PlaybackView } = await loadView('src/renderer/views/PlaybackView.js')
  assert.match(DiscoverView.template, /下载/)
  assert.match(PlaybackView.template, /下载/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/renderer/download-ui.test.js`
Expected: FAIL because there is no download UI yet.

- [ ] **Step 3: Write minimal implementation**

```vue
<!-- DiscoverView row controls -->
<button @click="downloadTrack(track)">下载</button>

<!-- PlaybackView hero / current track area -->
<button @click="downloadCurrentTrack" :disabled="playerStore.currentTrack?.sourceType !== 'netease'">下载</button>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/renderer/download-ui.test.js`
Expected: PASS.

### Task 6: Connect the download service to the local library

**Files:**
- Modify: `electron/main/index.js`
- Modify: `electron/main/library-repository.js`
- Modify: `electron/main/download-service.js`
- Test: `tests/electron/main/download-library-integration.test.js`

- [ ] **Step 1: Write the failing test**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createDownloadService } = require('../../../electron/main/download-service')
const { listCachedTracks } = require('../../../electron/main/library-repository')

test('completed download is visible after library refresh', async () => {
  const libraryCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-library-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-runtime-'))
  const service = createDownloadService({
    cacheDir,
    libraryCacheDir,
    resolveStreamUrl: async () => ({ url: 'https://media.example/song.mp3' }),
    fetchStream: async () => Buffer.from('audio-bytes'),
    onLibraryRefresh: async () => undefined
  })

  const result = await service.downloadTrack({
    id: 'netease:72394',
    sourceType: 'netease',
    sourceTrackId: '72394',
    title: 'Song',
    artist: 'Artist',
    album: 'Album'
  })

  const tracks = await listCachedTracks(libraryCacheDir)
  assert.equal(result.status, 'ready')
  assert.equal(tracks[0].title, 'Song')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/electron/main/download-library-integration.test.js`
Expected: FAIL because downloads are not yet wired to the library.

- [ ] **Step 3: Write minimal implementation**

```js
const crypto = require('node:crypto')
const { loadLibraryIndex, saveLibraryIndex } = require('./library-repository')

async function upsertDownloadedTrackIntoLibrary(cacheDir, track) {
  const index = await loadLibraryIndex(cacheDir)
  index.tracks[track.path] = track
  await saveLibraryIndex(cacheDir, index)
}

await upsertDownloadedTrackIntoLibrary(libraryCacheDir, {
  id: `local:${crypto.createHash('sha1').update(downloadPath).digest('hex')}`,
  sourceType: 'local',
  source: 'local',
  path: downloadPath,
  fileName,
  title: track.title || '',
  artist: track.artist || '',
  album: track.album || '',
  lyrics: track.lyrics || '',
  lyricsStatus: track.lyricsStatus || 'idle',
  lyricsError: ''
})
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/electron/main/download-library-integration.test.js`
Expected: PASS.

### Task 7: Run the focused suite and clean up regressions

**Files:**
- Modify: only files touched above

- [ ] **Step 1: Run the focused suite**

Run:
`node tests/electron/main/download-repository.test.js && node tests/electron/main/download-service.test.js && node tests/renderer/preload-api.test.js && node tests/renderer/player-store-downloads.test.js && node tests/renderer/download-ui.test.js && node tests/electron/main/download-library-integration.test.js`

Expected: all commands exit 0.

- [ ] **Step 2: Fix any failing assertion**

Update only the file implicated by the failing assertion. Avoid expanding scope unless the failure proves a broader design issue.

- [ ] **Step 3: Re-run the same focused suite**

Run the same command again.
Expected: all commands exit 0.
