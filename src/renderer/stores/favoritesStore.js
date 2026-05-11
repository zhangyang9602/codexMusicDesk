import { defineStore } from 'pinia'

function normalizeFavorite(track = {}) {
  return {
    id: track.id || '',
    sourceType: track.sourceType || track.source || 'local',
    source: track.source || track.sourceType || 'local',
    sourceTrackId: track.sourceTrackId || '',
    path: track.path || '',
    fileName: track.fileName || '',
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    title: track.title || '',
    artist: track.artist || '',
    album: track.album || '',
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
        item.id !== track.id
          ? item
          : normalizeFavorite({
              ...item,
              ...track,
              favoritedAt: item.favoritedAt
            })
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
