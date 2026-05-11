const axios = require('axios')
const { normalizeNetEaseSong } = require('./track-normalizer')

function createNetEaseClient(options = {}) {
  const request = options.request || axios.get
  const searchEndpoints = Array.isArray(options.searchEndpoints) && options.searchEndpoints.length
    ? options.searchEndpoints
    : [
        'https://music.163.com/api/search/get/web',
        'https://netease-cloud-music-api-five-roan-88.vercel.app/cloudsearch'
      ]
  const streamEndpoints = Array.isArray(options.streamEndpoints) && options.streamEndpoints.length
    ? options.streamEndpoints
    : [
        'https://music.163.com/api/song/enhance/player/url',
        'https://netease-cloud-music-api-five-roan-88.vercel.app/song/url/v1',
        'https://neteasecloudmusicapi.vercel.app/song/url/v1'
      ]
  const lyricEndpoints = Array.isArray(options.lyricsEndpoints) && options.lyricsEndpoints.length
    ? options.lyricsEndpoints
    : options.lyricsEndpoint
      ? [options.lyricsEndpoint]
      : [
          'https://music.163.com/api/song/lyric',
          'https://netease-cloud-music-api-five-roan-88.vercel.app/lyric'
        ]

  async function searchWithFallback(keyword) {
    const failures = []

    for (const endpoint of searchEndpoints) {
      try {
        if (endpoint.includes('/api/search/get/web')) {
          return await request(endpoint, {
            params: { s: keyword, type: 1, limit: 20 },
            timeout: 15000
          })
        }

        return await request(endpoint, {
          params: { keywords: keyword, limit: 20 },
          timeout: 15000
        })
      } catch (error) {
        failures.push(error)
      }
    }

    const lastError = failures.at(-1)
    const reason = lastError instanceof Error ? lastError.message : 'unknown network failure'
    const aggregate = new Error(`Online search failed: ${reason}`)
    aggregate.cause = lastError
    throw aggregate
  }

  async function resolveStreamWithFallback(trackId) {
    const failures = []
    const numericTrackId = Number(trackId)
    const officialTrackId = Number.isFinite(numericTrackId) ? numericTrackId : trackId

    for (const endpoint of streamEndpoints) {
      try {
        const isOfficialEndpoint = endpoint.includes('music.163.com/api/song/enhance/player/url')
        const requestUrl = isOfficialEndpoint
          ? `${endpoint}?ids=[${officialTrackId}]&br=320000`
          : endpoint
        const response = await request(
          requestUrl,
          isOfficialEndpoint
            ? {
                timeout: 15000,
                headers: {
                  'User-Agent': 'Mozilla/5.0'
                }
              }
            : {
                params: { id: trackId, level: 'standard' },
                timeout: 15000
              }
        )
        const payload = Array.isArray(response?.data?.data) ? response.data.data[0] : null
        if (payload?.url) {
          return {
            url: payload.url,
            expiresAt: null,
            sourceEndpoint: endpoint
          }
        }
        failures.push(new Error('Track is not playable'))
      } catch (error) {
        failures.push(error)
      }
    }

    const lastError = failures.at(-1)
    const reason = lastError instanceof Error ? lastError.message : 'unknown network failure'
    const aggregate = new Error(`Stream URL resolution failed: ${reason}`)
    aggregate.cause = lastError
    throw aggregate
  }

  return {
    async searchSongs(keyword) {
      const response = await searchWithFallback(keyword)
      const songs = Array.isArray(response?.data?.result?.songs) ? response.data.result.songs : []
      return songs.map((song) => normalizeNetEaseSong(song))
    },
    async resolveStreamUrl(trackId) {
      return resolveStreamWithFallback(trackId)
    },
    async fetchLyrics(track) {
      let trackId = track?.sourceTrackId || ''
      if (!trackId && String(track?.id || '').startsWith('netease:')) {
        trackId = String(track.id).replace(/^netease:/, '')
      }
      if (!trackId) {
        const keyword = [track?.title, track?.artist].filter(Boolean).join(' ').trim()
        if (!keyword) return ''
        const response = await searchWithFallback(keyword)
        const songs = Array.isArray(response?.data?.result?.songs) ? response.data.result.songs : []
        const matchedTrack = songs.map((song) => normalizeNetEaseSong(song)).find((song) => song.sourceTrackId)
        trackId = matchedTrack?.sourceTrackId || ''
      }
      if (!trackId) return ''

      const failures = []
      for (const endpoint of lyricEndpoints) {
        try {
          const response = await request(
            endpoint,
            endpoint.includes('music.163.com/api/song/lyric')
              ? {
                  params: { id: trackId, lv: -1, kv: -1, tv: -1 }
                }
              : {
                  params: { id: trackId }
                }
          )

          const lyric = response?.data?.lrc?.lyric || ''
          if (typeof lyric === 'string' && lyric.trim()) {
            return lyric.trim()
          }
          failures.push(new Error('Lyrics unavailable'))
        } catch (error) {
          failures.push(error)
        }
      }

      const lastError = failures.at(-1)
      return lastError instanceof Error ? '' : ''
    }
  }
}

module.exports = { createNetEaseClient }
