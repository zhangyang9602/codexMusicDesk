const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { compile } = require('vue')

const componentFiles = [
  'src/renderer/shell/AppShell.js',
  'src/renderer/views/HomeView.js',
  'src/renderer/views/DiscoverView.js',
  'src/renderer/views/FavoritesView.js',
  'src/renderer/views/LibraryView.js',
  'src/renderer/views/LyricsView.js',
  'src/renderer/views/PlaybackView.js',
  'src/renderer/views/SettingsView.js'
]

for (const relativePath of componentFiles) {
  test(`template compiles for ${relativePath}`, async () => {
    const moduleUrl = pathToFileURL(path.join(process.cwd(), relativePath)).href
    const componentModule = await import(moduleUrl)
    const component = componentModule.default

    assert.equal(typeof component?.template, 'string')
    assert.doesNotThrow(() => compile(component.template))
  })
}

test('track cover controls open lyrics without triggering row playback', async () => {
  const viewFiles = [
    'src/renderer/views/HomeView.js',
    'src/renderer/views/DiscoverView.js',
    'src/renderer/views/LibraryView.js'
  ]

  for (const relativePath of viewFiles) {
    const moduleUrl = pathToFileURL(path.join(process.cwd(), relativePath)).href
    const componentModule = await import(moduleUrl)
    const component = componentModule.default

    assert.match(component.template, /@click\.stop="openLyricsForTrack\(track\)"/)
    assert.match(component.template, /class="track-cover cover-button"/)
  }
})

test('favorites entry points and page controls are present', async () => {
  const shellUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/shell/AppShell.js')).href
  const libraryUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LibraryView.js')).href
  const discoverUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/DiscoverView.js')).href
  const playbackUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/PlaybackView.js')).href
  const favoritesUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/FavoritesView.js')).href

  const { default: AppShell } = await import(shellUrl)
  const { default: LibraryView } = await import(libraryUrl)
  const { default: DiscoverView } = await import(discoverUrl)
  const { default: PlaybackView } = await import(playbackUrl)
  const { default: FavoritesView } = await import(favoritesUrl)

  assert.match(AppShell.template, /RouterLink to="\/favorites"/)
  assert.match(LibraryView.template, /@click\.stop="toggleFavorite\(track\)"/)
  assert.match(DiscoverView.template, /@click="toggleFavorite\(track\)"/)
  assert.match(PlaybackView.template, /@click="toggleCurrentTrack"/)
  assert.match(FavoritesView.template, /v-model="favoritesStore.searchQuery"/)
  assert.match(FavoritesView.template, /v-model="favoritesStore.sourceFilter"/)
  assert.match(FavoritesView.template, /v-model="favoritesStore.downloadedFilter"/)
  assert.match(FavoritesView.template, /v-model="favoritesStore.sortMode"/)
  assert.match(FavoritesView.template, /@click="toggleFavorite\(track\)"/)
})

test('playback queue exposes management actions', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/PlaybackView.js')).href
  const componentModule = await import(moduleUrl)
  const component = componentModule.default

  assert.match(component.template, /@click\.stop="moveQueueIndexToNext\(index\)"/)
  assert.match(component.template, /@click\.stop="removeQueueIndex\(index\)"/)
  assert.match(component.template, /@click="clearQueue"/)
})
