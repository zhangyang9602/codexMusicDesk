const { createTrackKey, loadLyric, saveLyric } = require('./lyrics-repository')

function createLyricsService(options = {}) {
  const cacheDir = options.cacheDir || ''
  const fetchLyrics = options.fetchLyrics || (async () => '')
  const alignLyrics = options.alignLyrics || (async () => null)

  async function maybeAlignLyrics(track, content) {
    if (!track?.includeAlignment || !content) return null

    try {
      const alignment = await alignLyrics({
        ...track,
        lyrics: content
      })
      return alignment?.status === 'ready' ? alignment : null
    } catch (_error) {
      return null
    }
  }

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
        const alignment = await maybeAlignLyrics(track, track.lyrics)
        return { status: 'ready', content: track.lyrics, errorMessage: '', alignment }
      }

      const trackKey = createTrackKey(track)
      const cached = await loadLyric(cacheDir, trackKey)
      if (cached?.content) {
        const alignment = await maybeAlignLyrics(track, cached.content)
        return { status: 'ready', content: cached.content, errorMessage: '', alignment }
      }

      try {
        const content = await fetchLyrics(track)
        if (!content) {
          throw new Error('lyrics unavailable')
        }
        await this.saveLyrics({
          trackKey,
          source: track.sourceType || track.source || '',
          content
        })
        const alignment = await maybeAlignLyrics(track, content)
        return { status: 'ready', content, errorMessage: '', alignment }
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
