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
          return {
            ...cached,
            fromCache: true
          }
        }
      }

      const fresh = await neteaseClient.resolveStreamUrl(track.sourceTrackId)
      const now = new Date().toISOString()
      const record = {
        trackKey,
        url: fresh.url,
        sourceEndpoint: fresh.sourceEndpoint || '',
        fetchedAt: now,
        lastValidatedAt: now
      }
      await saveStreamUrlRecord(cacheDir, record)

      return {
        ...record,
        fromCache: false
      }
    }
  }
}

module.exports = { createStreamResolver }
