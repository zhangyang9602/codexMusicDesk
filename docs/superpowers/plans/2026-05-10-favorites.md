# Favorites Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build persistent track favorites for both local and online songs, add favorite toggles to the main music surfaces, and ship a dedicated favorites page with search, filtering, and sorting.

**Architecture:** Add a new Electron main user-media repository that stores favorites plus a reserved playlists field, expose it through preload and IPC, and keep renderer state in a dedicated Pinia favorites store. Integrate the store into library, discover, playback, shell navigation, and a new favorites view while preserving the current playback and lyrics interactions.

**Tech Stack:** Electron main IPC, Node.js filesystem persistence, Vue 3, Pinia, Vue Router, Node test runner

---

## File Structure

### Main-process persistence and IPC

- Create: `electron/main/user-media-repository.js`
  - Owns loading, normalizing, and writing the user media document with `favorites` and reserved `playlists`.
- Modify: `electron/main/ipc.js`
  - Register favorites IPC handlers.
- Modify: `electron/main/index.js`
  - Construct the repository-backed favorites controller and pass it into IPC registration.

### Preload bridge

- Modify: `electron/preload/index.js`
  - Expose favorites methods to the renderer.

### Renderer state and routing

- Create: `src/renderer/stores/favoritesStore.js`
  - Owns favorite hydration, toggling, derived filters, and sort behavior.
- Create: `src/renderer/views/FavoritesView.js`
  - Dedicated favorites page UI.
- Modify: `src/renderer/main.js`
  - Register the favorites route and hydrate the favorites store at startup.

### Renderer page integration

- Modify: `src/renderer/shell/AppShell.js`
  - Add favorites nav entry.
- Modify: `src/renderer/views/LibraryView.js`
  - Add favorite toggle per local track row.
- Modify: `src/renderer/views/DiscoverView.js`
  - Add favorite toggle per online result row.
- Modify: `src/renderer/views/PlaybackView.js`
  - Add current-track favorite toggle.
- Modify: `src/renderer/stores/playerStore.js`
  - Optionally expose a small helper to let favorites replay tracks cleanly if needed.

### Tests

- Create: `tests/electron/main/user-media-repository.test.js`
  - Covers repository persistence, dedupe, removal, and timestamp preservation.
- Create: `tests/renderer/favorites-store.test.js`
  - Covers hydration, toggling, derived filters, sort behavior, and metadata refresh.
- Modify: `tests/renderer/preload-api.test.js`
  - Assert favorites API is bridged through preload.
- Modify: `tests/renderer/template.test.js`
  - Assert favorites navigation and favorite-control hooks exist.
- Modify: `package.json`
  - Include new test files in the existing `npm test` chain.

## Task 1: Build The User Media Repository

**Files:**
- Create: `electron/main/user-media-repository.js`
- Test: `tests/electron/main/user-media-repository.test.js`
- Modify: `package.json`

- [ ] **Step 1: Write the failing repository tests**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

const {
  createUserMediaRepository
} = require('../../../electron/main/user-media-repository')

test('user media repository loads a default document when the file is missing', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const document = await repository.load()

    assert.equal(document.version, 1)
    assert.deepEqual(document.favorites, [])
    assert.deepEqual(document.playlists, [])
    assert.equal(typeof document.updatedAt, 'string')
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('user media repository toggles favorites by track id without duplication', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const track = {
      id: 'netease:42',
      sourceType: 'netease',
      source: 'netease',
      sourceTrackId: '42',
      title: 'Song',
      artist: 'Artist',
      album: 'Album',
      coverArtUrl: 'https://example.com/cover.jpg'
    }

    const added = await repository.toggleFavorite(track)
    assert.equal(added.favorites.length, 1)
    assert.equal(added.favorites[0].id, 'netease:42')
    assert.equal(typeof added.favorites[0].favoritedAt, 'string')

    const refreshed = await repository.toggleFavorite({
      ...track,
      coverArtUrl: 'https://example.com/cover-next.jpg'
    })
    assert.equal(refreshed.favorites.length, 0)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('user media repository updates favorite metadata without changing favoritedAt', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const added = await repository.saveFavorite({
      id: 'local:abc',
      sourceType: 'local',
      source: 'local',
      title: 'First Title',
      artist: 'Artist',
      album: 'Album',
      downloadStatus: 'idle'
    })

    const originalTimestamp = added.favorites[0].favoritedAt

    const updated = await repository.saveFavorite({
      id: 'local:abc',
      sourceType: 'local',
      source: 'local',
      title: 'Better Title',
      artist: 'Artist',
      album: 'Album',
      downloadStatus: 'ready',
      downloadPath: 'C:\\\\Downloads\\\\song.mp3'
    })

    assert.equal(updated.favorites.length, 1)
    assert.equal(updated.favorites[0].title, 'Better Title')
    assert.equal(updated.favorites[0].downloadStatus, 'ready')
    assert.equal(updated.favorites[0].favoritedAt, originalTimestamp)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})
```

- [ ] **Step 2: Run the repository tests to verify they fail**

Run: `node tests/electron/main/user-media-repository.test.js`  
Expected: FAIL with module-not-found or missing export errors for `user-media-repository`.

- [ ] **Step 3: Write the minimal repository implementation**

```js
const fs = require('node:fs/promises')
const path = require('node:path')

function createDefaultDocument() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    favorites: [],
    playlists: []
  }
}

function normalizeFavorite(track = {}, favoritedAt = '') {
  return {
    id: track.id || '',
    sourceType: track.sourceType || track.source || 'local',
    source: track.source || track.sourceType || 'local',
    sourceTrackId: track.sourceTrackId || '',
    path: track.path || '',
    fileName: track.fileName || '',
    title: track.title || '',
    artist: track.artist || '',
    album: track.album || '',
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    coverArtPath: track.coverArtPath || '',
    coverArtUrl: track.coverArtUrl || '',
    downloadStatus: track.downloadStatus || 'idle',
    downloadPath: track.downloadPath || '',
    streamUrl: track.streamUrl || '',
    streamUrlExpiresAt: track.streamUrlExpiresAt || null,
    favoritedAt: favoritedAt || new Date().toISOString()
  }
}

function normalizeDocument(raw = {}) {
  const defaults = createDefaultDocument()
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : defaults.updatedAt,
    favorites: Array.isArray(raw.favorites)
      ? raw.favorites.filter((item) => item && item.id).map((item) => normalizeFavorite(item, item.favoritedAt))
      : [],
    playlists: Array.isArray(raw.playlists) ? raw.playlists : []
  }
}

function createUserMediaRepository({ filePath }) {
  async function readDocument() {
    try {
      const raw = JSON.parse(await fs.readFile(filePath, 'utf8'))
      return normalizeDocument(raw)
    } catch {
      return createDefaultDocument()
    }
  }

  async function writeDocument(document) {
    const nextDocument = {
      ...normalizeDocument(document),
      updatedAt: new Date().toISOString()
    }
    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(filePath, `${JSON.stringify(nextDocument, null, 2)}\n`, 'utf8')
    return nextDocument
  }

  return {
    async load() {
      return readDocument()
    },
    async listFavorites() {
      const document = await readDocument()
      return document.favorites
    },
    async saveFavorite(track) {
      const document = await readDocument()
      const existing = document.favorites.find((item) => item.id === track.id)
      const nextFavorite = normalizeFavorite(track, existing?.favoritedAt || '')
      const favorites = existing
        ? document.favorites.map((item) => (item.id === nextFavorite.id ? nextFavorite : item))
        : [nextFavorite, ...document.favorites]
      return writeDocument({ ...document, favorites })
    },
    async removeFavorite(trackId) {
      const document = await readDocument()
      return writeDocument({
        ...document,
        favorites: document.favorites.filter((item) => item.id !== trackId)
      })
    },
    async toggleFavorite(track) {
      const document = await readDocument()
      const exists = document.favorites.some((item) => item.id === track.id)
      return exists ? this.removeFavorite(track.id) : this.saveFavorite(track)
    }
  }
}

module.exports = {
  createDefaultDocument,
  normalizeFavorite,
  normalizeDocument,
  createUserMediaRepository
}
```

- [ ] **Step 4: Add the repository test file to the test script**

```json
{
  "scripts": {
    "test": "node tests/electron/main/player.test.js && node tests/electron/main/player-queue-end.test.js && node tests/electron/main/library.test.js && node tests/electron/main/user-media-repository.test.js && node tests/electron/main/online/netease-client.test.js && node tests/electron/main/online/stream-resolver.test.js && node tests/electron/main/lyrics-service.test.js && node tests/electron/main/lyrics-alignment-repository.test.js && node tests/electron/main/lyrics-alignment-service.test.js && node tests/electron/main/stream-url-repository.test.js && node tests/electron/main/download-repository.test.js && node tests/electron/main/download-service.test.js && node tests/electron/main/download-library-integration.test.js && node tests/electron/main/settings-controller.test.js && node tests/electron/main/cache-controller.test.js && node tests/renderer/template.test.js && node tests/renderer/asset-loading.test.js && node tests/renderer/ipc-serialization.test.js && node tests/renderer/preload-api.test.js && node tests/renderer/settings-store.test.js && node tests/renderer/settings-cache-ui.test.js && node tests/renderer/media-utils.test.js && node tests/renderer/audio-engine.test.js && node tests/renderer/player-store.test.js && node tests/renderer/player-store-downloads.test.js && node tests/renderer/player-store-online.test.js && node tests/renderer/online-playback-error.test.js && node tests/renderer/online-stream-refresh.test.js && node tests/renderer/discover-view.test.js && node tests/renderer/download-ui.test.js && node tests/renderer/playback-lyrics.test.js && node tests/renderer/lyrics-utils.test.js"
  }
}
```

- [ ] **Step 5: Run the repository tests to verify they pass**

Run: `node tests/electron/main/user-media-repository.test.js`  
Expected: PASS with all repository tests green.

- [ ] **Step 6: Commit**

```bash
git add electron/main/user-media-repository.js tests/electron/main/user-media-repository.test.js package.json
git commit -m "feat: add user media repository for favorites"
```

## Task 2: Wire Favorites Through Main Process, IPC, And Preload

**Files:**
- Modify: `electron/main/index.js`
- Modify: `electron/main/ipc.js`
- Modify: `electron/preload/index.js`
- Modify: `tests/renderer/preload-api.test.js`

- [ ] **Step 1: Write the failing preload bridge assertions**

```js
assert.equal(typeof exposed.api.favorites.list, 'function')
assert.equal(typeof exposed.api.favorites.save, 'function')
assert.equal(typeof exposed.api.favorites.remove, 'function')
assert.equal(typeof exposed.api.favorites.toggle, 'function')

exposed.api.favorites.toggle({ id: 'local:1', title: 'Song' })
assert.deepEqual(invocations.at(-1), ['favorites:toggle', { id: 'local:1', title: 'Song' }])
```

- [ ] **Step 2: Run the preload API test to verify it fails**

Run: `node tests/renderer/preload-api.test.js`  
Expected: FAIL because `api.favorites` is undefined.

- [ ] **Step 3: Register the favorites repository in Electron main**

```js
const { createUserMediaRepository } = require('./user-media-repository')

const userMediaRepository = createUserMediaRepository({
  filePath: path.join(app.getPath('userData'), 'user-media.json')
})
```

Pass it into IPC registration:

```js
registerIpc({
  mainWindow,
  playerController,
  libraryController,
  onlineController,
  downloadController,
  cacheController,
  lyricsController,
  streamResolver,
  settingsController,
  userMediaRepository,
  app
})
```

- [ ] **Step 4: Add favorites IPC handlers**

```js
ipcMain.handle('favorites:list', () => userMediaRepository.listFavorites())
ipcMain.handle('favorites:save', (_event, track) => userMediaRepository.saveFavorite(track))
ipcMain.handle('favorites:remove', (_event, trackId) => userMediaRepository.removeFavorite(trackId))
ipcMain.handle('favorites:toggle', (_event, track) => userMediaRepository.toggleFavorite(track))
```

- [ ] **Step 5: Expose favorites methods in preload**

```js
favorites: {
  list: () => ipcRenderer.invoke('favorites:list'),
  save: (track) => ipcRenderer.invoke('favorites:save', track),
  remove: (trackId) => ipcRenderer.invoke('favorites:remove', trackId),
  toggle: (track) => ipcRenderer.invoke('favorites:toggle', track)
},
```

- [ ] **Step 6: Run the preload API test to verify it passes**

Run: `node tests/renderer/preload-api.test.js`  
Expected: PASS and the final favorites invocation matches `['favorites:toggle', payload]`.

- [ ] **Step 7: Commit**

```bash
git add electron/main/index.js electron/main/ipc.js electron/preload/index.js tests/renderer/preload-api.test.js
git commit -m "feat: expose favorites ipc bridge"
```

## Task 3: Build The Favorites Store

**Files:**
- Create: `src/renderer/stores/favoritesStore.js`
- Create: `tests/renderer/favorites-store.test.js`

- [ ] **Step 1: Write the failing favorites store tests**

```js
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadFavoritesStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/favoritesStore.js')).href
  return import(moduleUrl)
}

test('favorites store hydrates favorites and reports favorite state', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  global.window = {
    api: {
      favorites: {
        list: async () => [
          {
            id: 'local:1',
            sourceType: 'local',
            source: 'local',
            title: 'Song One',
            artist: 'Artist A',
            album: 'Album A',
            favoritedAt: '2026-05-10T10:00:00.000Z',
            downloadStatus: 'ready'
          }
        ],
        toggle: async () => ({ favorites: [] })
      }
    }
  }

  const { useFavoritesStore } = await loadFavoritesStoreModule()
  setActivePinia(createPinia())
  const store = useFavoritesStore()

  await store.hydrate()

  assert.equal(store.items.length, 1)
  assert.equal(store.isFavorited({ id: 'local:1' }), true)
  delete global.window
})

test('favorites store filters and sorts favorites', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { useFavoritesStore } = await loadFavoritesStoreModule()

  global.window = {
    api: {
      favorites: {
        list: async () => []
      }
    }
  }

  setActivePinia(createPinia())
  const store = useFavoritesStore()
  store.items = [
    {
      id: 'local:1',
      sourceType: 'local',
      source: 'local',
      title: 'Alpha',
      artist: 'Artist B',
      album: 'Album',
      favoritedAt: '2026-05-10T11:00:00.000Z',
      downloadStatus: 'ready'
    },
    {
      id: 'netease:2',
      sourceType: 'netease',
      source: 'netease',
      title: 'Beta',
      artist: 'Artist A',
      album: 'Album',
      favoritedAt: '2026-05-10T12:00:00.000Z',
      downloadStatus: 'idle'
    }
  ]

  assert.deepEqual(store.filteredItems.map((item) => item.id), ['netease:2', 'local:1'])

  store.searchQuery = 'alp'
  assert.deepEqual(store.filteredItems.map((item) => item.id), ['local:1'])

  store.searchQuery = ''
  store.sourceFilter = 'online'
  assert.deepEqual(store.filteredItems.map((item) => item.id), ['netease:2'])

  store.sourceFilter = 'all'
  store.downloadedFilter = 'downloaded'
  assert.deepEqual(store.filteredItems.map((item) => item.id), ['local:1'])

  store.downloadedFilter = 'all'
  store.sortMode = 'song'
  assert.deepEqual(store.filteredItems.map((item) => item.id), ['local:1', 'netease:2'])
  delete global.window
})
```

- [ ] **Step 2: Run the favorites store tests to verify they fail**

Run: `node tests/renderer/favorites-store.test.js`  
Expected: FAIL because `favoritesStore.js` does not exist.

- [ ] **Step 3: Write the minimal favorites store**

```js
import { defineStore } from 'pinia'

function normalizeFavorite(track = {}) {
  return {
    id: track.id || '',
    sourceType: track.sourceType || track.source || 'local',
    source: track.source || track.sourceType || 'local',
    sourceTrackId: track.sourceTrackId || '',
    path: track.path || '',
    fileName: track.fileName || '',
    title: track.title || '',
    artist: track.artist || '',
    album: track.album || '',
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    coverArtPath: track.coverArtPath || '',
    coverArtUrl: track.coverArtUrl || '',
    downloadStatus: track.downloadStatus || 'idle',
    downloadPath: track.downloadPath || '',
    streamUrl: track.streamUrl || '',
    streamUrlExpiresAt: track.streamUrlExpiresAt || null,
    favoritedAt: track.favoritedAt || ''
  }
}

function isDownloaded(track) {
  return track.downloadStatus === 'ready' || Boolean(track.downloadPath)
}

export const useFavoritesStore = defineStore('favorites', {
  state: () => ({
    items: [],
    isLoading: false,
    error: '',
    searchQuery: '',
    sourceFilter: 'all',
    downloadedFilter: 'all',
    sortMode: 'recent'
  }),
  getters: {
    hasItems(state) {
      return state.items.length > 0
    },
    filteredItems(state) {
      const query = state.searchQuery.trim().toLowerCase()
      return [...state.items]
        .filter((item) => {
          if (state.sourceFilter === 'local' && item.sourceType !== 'local') return false
          if (state.sourceFilter === 'online' && item.sourceType === 'local') return false
          if (state.downloadedFilter === 'downloaded' && !isDownloaded(item)) return false
          if (!query) return true
          const haystack = `${item.title} ${item.artist} ${item.album}`.toLowerCase()
          return haystack.includes(query)
        })
        .sort((left, right) => {
          if (state.sortMode === 'song') {
            const leftKey = `${left.title}\u0000${left.artist}\u0000${left.album}`.toLowerCase()
            const rightKey = `${right.title}\u0000${right.artist}\u0000${right.album}`.toLowerCase()
            return leftKey.localeCompare(rightKey)
          }
          return String(right.favoritedAt).localeCompare(String(left.favoritedAt))
        })
    }
  },
  actions: {
    applyItems(items = []) {
      this.items = Array.isArray(items) ? items.map((item) => normalizeFavorite(item)) : []
    },
    isFavorited(track) {
      return Boolean(track?.id) && this.items.some((item) => item.id === track.id)
    },
    mergeTrackSnapshot(track) {
      if (!track?.id) return
      this.items = this.items.map((item) =>
        item.id !== track.id ? item : normalizeFavorite({ ...item, ...track, favoritedAt: item.favoritedAt })
      )
    },
    async hydrate() {
      this.isLoading = true
      this.error = ''
      try {
        const items = await window.api.favorites.list()
        this.applyItems(items)
      } catch (error) {
        this.error = error instanceof Error ? error.message : '收藏加载失败'
        this.applyItems([])
      } finally {
        this.isLoading = false
      }
    },
    async toggle(track) {
      const document = await window.api.favorites.toggle(normalizeFavorite(track))
      this.applyItems(document.favorites)
      return this.isFavorited(track)
    }
  }
})
```

- [ ] **Step 4: Run the favorites store tests to verify they pass**

Run: `node tests/renderer/favorites-store.test.js`  
Expected: PASS for hydration, favorite-state checks, filter behavior, and sorting.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/stores/favoritesStore.js tests/renderer/favorites-store.test.js
git commit -m "feat: add favorites store"
```

## Task 4: Add Routing, Navigation, And The Favorites View

**Files:**
- Create: `src/renderer/views/FavoritesView.js`
- Modify: `src/renderer/main.js`
- Modify: `src/renderer/shell/AppShell.js`
- Modify: `tests/renderer/template.test.js`

- [ ] **Step 1: Write the failing template assertions for favorites routing**

```js
const favoritesViewPath = 'src/renderer/views/FavoritesView.js'
assert.ok(componentFiles.includes(favoritesViewPath))
assert.match(AppShell.template, /RouterLink to="\\/favorites"/)
assert.match(FavoritesView.template, /v-model="favoritesStore.searchQuery"/)
assert.match(FavoritesView.template, /favoritesStore.sourceFilter/)
assert.match(FavoritesView.template, /favoritesStore.downloadedFilter/)
assert.match(FavoritesView.template, /favoritesStore.sortMode/)
```

- [ ] **Step 2: Run the template test to verify it fails**

Run: `node tests/renderer/template.test.js`  
Expected: FAIL because the favorites route and view are missing.

- [ ] **Step 3: Register the route and hydrate the store at startup**

```js
import FavoritesView from './views/FavoritesView.js'
import { useFavoritesStore } from './stores/favoritesStore.js'

const routes = [
  { path: '/', component: HomeView },
  { path: '/discover', component: DiscoverView },
  { path: '/library', component: LibraryView },
  { path: '/favorites', component: FavoritesView },
  { path: '/lyrics', component: LyricsView },
  { path: '/playback', component: PlaybackView },
  { path: '/settings', component: SettingsView }
]

const favoritesStore = useFavoritesStore(pinia)
favoritesStore.hydrate()
```

- [ ] **Step 4: Add the favorites navigation entry**

```vue
<RouterLink to="/favorites">收藏</RouterLink>
```

- [ ] **Step 5: Create the minimal favorites page**

```js
import { defineComponent } from 'vue'
import { useFavoritesStore } from '../stores/favoritesStore.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'FavoritesView',
  setup() {
    const favoritesStore = useFavoritesStore()
    const playerStore = usePlayerStore()

    const playFavorite = async (track, index) => {
      const loaded = await playerStore.loadQueue(favoritesStore.filteredItems, index)
      if (!loaded) return
      await playerStore.play(track)
    }

    const toggleFavorite = async (track) => {
      await favoritesStore.toggle(track)
    }

    const coverStyle = (track) => {
      const coverUrl = resolveFileUrl(track?.coverArtPath) || track?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    }

    return {
      favoritesStore,
      playFavorite,
      toggleFavorite,
      coverStyle,
      formatTime
    }
  },
  template: `
    <section class="stack gap-20">
      <div class="section-head">
        <div>
          <h1>收藏</h1>
          <p>集中查看你收藏的本地与在线歌曲。</p>
        </div>
      </div>

      <div class="controls">
        <input v-model="favoritesStore.searchQuery" class="path-input" placeholder="搜索歌曲、歌手或专辑" />
        <select v-model="favoritesStore.sourceFilter">
          <option value="all">全部来源</option>
          <option value="local">本地</option>
          <option value="online">在线</option>
        </select>
        <select v-model="favoritesStore.downloadedFilter">
          <option value="all">全部状态</option>
          <option value="downloaded">仅已下载</option>
        </select>
        <select v-model="favoritesStore.sortMode">
          <option value="recent">最近收藏</option>
          <option value="song">歌曲信息</option>
        </select>
      </div>

      <div v-if="!favoritesStore.hasItems" class="empty-state">
        还没有收藏歌曲。
      </div>

      <div v-else-if="favoritesStore.filteredItems.length === 0" class="empty-state">
        当前筛选条件下没有结果。
      </div>

      <div v-else class="track-list">
        <div v-for="(track, index) in favoritesStore.filteredItems" :key="track.id" class="track-row">
          <div class="track-card-main">
            <div class="track-cover" :style="coverStyle(track)"></div>
            <div class="track-main">
              <strong>{{ track.title }}</strong>
              <span class="muted">{{ track.artist }}</span>
            </div>
          </div>
          <div class="track-meta">
            <span>{{ track.album }}</span>
            <span class="muted">{{ formatTime(track.duration) }}</span>
            <div class="controls">
              <button @click="playFavorite(track, index)">播放</button>
              <button @click="toggleFavorite(track)">取消收藏</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `
})
```

- [ ] **Step 6: Run the template test to verify it passes**

Run: `node tests/renderer/template.test.js`  
Expected: PASS and the favorites route/view compile successfully.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/main.js src/renderer/shell/AppShell.js src/renderer/views/FavoritesView.js tests/renderer/template.test.js
git commit -m "feat: add favorites page and navigation"
```

## Task 5: Add Favorite Controls To Library, Discover, And Playback

**Files:**
- Modify: `src/renderer/views/LibraryView.js`
- Modify: `src/renderer/views/DiscoverView.js`
- Modify: `src/renderer/views/PlaybackView.js`
- Modify: `tests/renderer/template.test.js`

- [ ] **Step 1: Extend the template test with favorite-control assertions**

```js
assert.match(LibraryView.template, /@click\.stop="toggleFavorite\(track\)"/)
assert.match(DiscoverView.template, /@click="toggleFavorite\(track\)"/)
assert.match(PlaybackView.template, /@click="toggleCurrentTrack"/)
```

- [ ] **Step 2: Run the template test to verify it fails**

Run: `node tests/renderer/template.test.js`  
Expected: FAIL because the favorite control hooks do not exist yet.

- [ ] **Step 3: Add the library favorite toggle**

```js
import { useFavoritesStore } from '../stores/favoritesStore.js'

const favoritesStore = useFavoritesStore()

const toggleFavorite = async (track) => {
  await favoritesStore.toggle(track)
}
```

Template addition inside each row:

```vue
<button
  type="button"
  class="ghost-button"
  @click.stop="toggleFavorite(track)"
>
  {{ favoritesStore.isFavorited(track) ? '取消收藏' : '收藏' }}
</button>
```

- [ ] **Step 4: Add the discover favorite toggle**

```js
import { useFavoritesStore } from '../stores/favoritesStore.js'

const favoritesStore = useFavoritesStore()

const toggleFavorite = async (track) => {
  await favoritesStore.toggle(track)
}
```

Template addition in result controls:

```vue
<button @click="toggleFavorite(track)">
  {{ favoritesStore.isFavorited(track) ? '取消收藏' : '收藏' }}
</button>
```

- [ ] **Step 5: Add the playback current-track favorite toggle**

```js
import { useFavoritesStore } from '../stores/favoritesStore.js'

const favoritesStore = useFavoritesStore()

const toggleCurrentTrack = async () => {
  if (!playerStore.currentTrack) return
  await favoritesStore.toggle(playerStore.currentTrack)
}
```

Template addition in the hero copy area:

```vue
<button
  type="button"
  :disabled="!playerStore.currentTrack"
  @click="toggleCurrentTrack"
>
  {{ favoritesStore.isFavorited(playerStore.currentTrack) ? '取消收藏' : '收藏' }}
</button>
```

- [ ] **Step 6: Run the template test to verify it passes**

Run: `node tests/renderer/template.test.js`  
Expected: PASS and the favorite control hooks are present on all target views.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/views/LibraryView.js src/renderer/views/DiscoverView.js src/renderer/views/PlaybackView.js tests/renderer/template.test.js
git commit -m "feat: add favorite toggles to main views"
```

## Task 6: Sync Favorites Metadata With Existing Playback And Download Flows

**Files:**
- Modify: `src/renderer/stores/favoritesStore.js`
- Modify: `src/renderer/stores/playerStore.js`
- Modify: `tests/renderer/favorites-store.test.js`

- [ ] **Step 1: Write the failing metadata-refresh test**

```js
test('favorites store merges richer track snapshots without changing favoritedAt', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { useFavoritesStore } = await loadFavoritesStoreModule()

  global.window = {
    api: {
      favorites: {
        list: async () => []
      }
    }
  }

  setActivePinia(createPinia())
  const store = useFavoritesStore()
  store.items = [
    {
      id: 'netease:1',
      sourceType: 'netease',
      source: 'netease',
      title: 'Song',
      artist: 'Artist',
      album: 'Album',
      coverArtUrl: '',
      downloadStatus: 'idle',
      favoritedAt: '2026-05-10T12:00:00.000Z'
    }
  ]

  store.mergeTrackSnapshot({
    id: 'netease:1',
    coverArtUrl: 'https://example.com/cover.jpg',
    downloadStatus: 'ready',
    downloadPath: 'C:\\\\Downloads\\\\song.mp3'
  })

  assert.equal(store.items[0].coverArtUrl, 'https://example.com/cover.jpg')
  assert.equal(store.items[0].downloadStatus, 'ready')
  assert.equal(store.items[0].favoritedAt, '2026-05-10T12:00:00.000Z')
  delete global.window
})
```

- [ ] **Step 2: Run the favorites store tests to verify the new case fails if needed**

Run: `node tests/renderer/favorites-store.test.js`  
Expected: FAIL if the store is not yet preserving timestamp during merge.

- [ ] **Step 3: Thread favorite metadata refresh through existing track updates**

Update favorites store helper:

```js
mergeTrackSnapshot(track) {
  if (!track?.id) return
  this.items = this.items.map((item) =>
    item.id !== track.id
      ? item
      : normalizeFavorite({
          ...item,
          ...track,
          favoritedAt: item.favoritedAt
        })
  )
}
```

Update player store in track-refresh paths such as download completion:

```js
import { useFavoritesStore } from './favoritesStore.js'

const favoritesStore = useFavoritesStore()
favoritesStore.mergeTrackSnapshot(nextDownloadState)
```

Also merge current-track updates that materially improve stored track info:

```js
favoritesStore.mergeTrackSnapshot(nextTrack)
```

- [ ] **Step 4: Run the favorites store tests to verify they pass**

Run: `node tests/renderer/favorites-store.test.js`  
Expected: PASS for hydration, filters, sorting, and metadata refresh.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/stores/favoritesStore.js src/renderer/stores/playerStore.js tests/renderer/favorites-store.test.js
git commit -m "feat: keep favorites metadata in sync"
```

## Task 7: Run Full Verification

**Files:**
- No code changes required unless verification fails

- [ ] **Step 1: Run targeted tests**

Run: `node tests/electron/main/user-media-repository.test.js && node tests/renderer/favorites-store.test.js && node tests/renderer/preload-api.test.js && node tests/renderer/template.test.js`  
Expected: PASS across repository, store, preload, and template coverage.

- [ ] **Step 2: Run the full suite**

Run: `npm test`  
Expected: PASS with the full existing suite plus the new favorites tests.

- [ ] **Step 3: Inspect the final diff**

Run: `git diff --stat`  
Expected: Only favorites-related files and any required test-script updates appear.

- [ ] **Step 4: Commit the verification-complete state**

```bash
git add electron/main/user-media-repository.js electron/main/index.js electron/main/ipc.js electron/preload/index.js src/renderer/main.js src/renderer/shell/AppShell.js src/renderer/stores/favoritesStore.js src/renderer/stores/playerStore.js src/renderer/views/FavoritesView.js src/renderer/views/LibraryView.js src/renderer/views/DiscoverView.js src/renderer/views/PlaybackView.js tests/electron/main/user-media-repository.test.js tests/renderer/favorites-store.test.js tests/renderer/preload-api.test.js tests/renderer/template.test.js package.json
git commit -m "feat: add favorites experience"
```

## Self-Review

Spec coverage check:

- Persistent favorites repository: covered by Tasks 1 and 2.
- Playlist-ready document shape: covered by Task 1 repository format.
- Renderer favorites store: covered by Task 3.
- Favorites page with search, source filter, downloaded filter, and sorting: covered by Task 4.
- Favorite toggles in library, discover, playback, and favorites: covered by Tasks 4 and 5.
- Metadata refresh without changing `favoritedAt`: covered by Task 6.
- Main-process, preload, store, and view tests: covered by Tasks 1 through 7.

Placeholder scan:

- No `TODO`, `TBD`, or "appropriate handling" placeholders remain.
- Every code-changing task includes explicit snippets and exact files.
- Every verification step includes a concrete command and expected outcome.

Type consistency:

- Repository API names are `listFavorites`, `saveFavorite`, `removeFavorite`, and `toggleFavorite`.
- Preload API names are `list`, `save`, `remove`, and `toggle` under `api.favorites`.
- Renderer store entry point is `useFavoritesStore`.
- Derived list getter is `filteredItems`.

