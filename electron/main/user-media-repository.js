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
      const raw = await fs.readFile(filePath, 'utf8')
      return normalizeDocument(JSON.parse(raw))
    } catch (_error) {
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
      return writeDocument({
        ...document,
        favorites
      })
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
