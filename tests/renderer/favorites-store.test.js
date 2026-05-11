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
        ]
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

test('favorites store toggles favorites from the renderer api', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const calls = []
  global.window = {
    api: {
      favorites: {
        list: async () => [],
        toggle: async (track) => {
          calls.push(track)
          return {
            favorites: [
              {
                ...track,
                favoritedAt: '2026-05-10T12:00:00.000Z'
              }
            ]
          }
        }
      }
    }
  }

  const { useFavoritesStore } = await loadFavoritesStoreModule()
  setActivePinia(createPinia())
  const store = useFavoritesStore()

  const result = await store.toggle({
    id: 'netease:2',
    sourceType: 'netease',
    source: 'netease',
    title: 'Song Two',
    artist: 'Artist B',
    album: 'Album B'
  })

  assert.equal(result, true)
  assert.equal(calls.length, 1)
  assert.equal(store.items[0].id, 'netease:2')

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

test('favorites store merges richer snapshots without changing favoritedAt', async () => {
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
    downloadPath: 'C:\\Downloads\\song.mp3'
  })

  assert.equal(store.items[0].coverArtUrl, 'https://example.com/cover.jpg')
  assert.equal(store.items[0].downloadStatus, 'ready')
  assert.equal(store.items[0].favoritedAt, '2026-05-10T12:00:00.000Z')

  delete global.window
})
