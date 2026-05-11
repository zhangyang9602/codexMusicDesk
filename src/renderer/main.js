import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import AppShell from './shell/AppShell.js'
import HomeView from './views/HomeView.js'
import DiscoverView from './views/DiscoverView.js'
import FavoritesView from './views/FavoritesView.js'
import LibraryView from './views/LibraryView.js'
import LyricsView from './views/LyricsView.js'
import PlaybackView from './views/PlaybackView.js'
import SettingsView from './views/SettingsView.js'
import { createAudioEngine } from './services/audioEngine.js'
import { useFavoritesStore } from './stores/favoritesStore.js'
import { useSettingsStore } from './stores/settingsStore.js'
import { useLibraryStore } from './stores/libraryStore.js'
import { usePlayerStore } from './stores/playerStore.js'

const routes = [
  { path: '/', component: HomeView },
  { path: '/discover', component: DiscoverView },
  { path: '/favorites', component: FavoritesView },
  { path: '/library', component: LibraryView },
  { path: '/lyrics', component: LyricsView },
  { path: '/playback', component: PlaybackView },
  { path: '/settings', component: SettingsView }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

const app = createApp(AppShell)
const pinia = createPinia()

app.use(pinia)
app.use(router)

const settingsStore = useSettingsStore(pinia)
await settingsStore.hydrate()
router.afterEach((to) => {
  void settingsStore.persistRoute(to.fullPath)
})

const startupRoute = settingsStore.settings.startupRoute === 'last' ? settingsStore.settings.lastRoute : settingsStore.settings.startupRoute
if (startupRoute && startupRoute !== router.currentRoute.value.fullPath) {
  await router.replace(startupRoute)
}

app.mount('#app')

const playerStore = usePlayerStore(pinia)
const libraryStore = useLibraryStore(pinia)
const favoritesStore = useFavoritesStore(pinia)
libraryStore.hydrateFromCache()
favoritesStore.hydrate()
playerStore.subscribeToPlayer()
playerStore.hydrate()
createAudioEngine(playerStore)
