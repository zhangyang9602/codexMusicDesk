const test = require('node:test')
const assert = require('node:assert/strict')
const { createNetEaseClient } = require('../../../../electron/main/online/netease-client')

test('searchSongs normalizes NetEase song results into app track records', async () => {
  const client = createNetEaseClient({
    request: async () => ({
      data: {
        result: {
          songs: [
            {
              id: 123,
              name: 'Song A',
              dt: 181000,
              al: { name: 'Album A', picUrl: 'https://img.example/cover.jpg' },
              ar: [{ name: 'Artist A' }]
            }
          ]
        }
      }
    })
  })

  const tracks = await client.searchSongs('song a')

  assert.equal(tracks.length, 1)
  assert.deepEqual(tracks[0], {
    id: 'netease:123',
    sourceType: 'netease',
    source: 'netease',
    sourceTrackId: '123',
    title: 'Song A',
    artist: 'Artist A',
    album: 'Album A',
    duration: 181,
    coverArtUrl: 'https://img.example/cover.jpg',
    path: '',
    streamUrl: '',
    streamUrlExpiresAt: null,
    lyrics: '',
    lyricsStatus: 'idle',
    lyricsError: ''
  })
})

test('resolveStreamUrl returns a playable URL string', async () => {
  const client = createNetEaseClient({
    request: async () => ({
      data: {
        data: [{ id: 123, url: 'https://media.example/song-a.mp3' }]
      }
    })
  })

  const stream = await client.resolveStreamUrl('123')

  assert.equal(stream.url, 'https://media.example/song-a.mp3')
})

test('resolveStreamUrl throws when no playable URL is returned', async () => {
  const client = createNetEaseClient({
    request: async () => ({
      data: {
        data: [{ id: 123, url: null }]
      }
    })
  })

  await assert.rejects(() => client.resolveStreamUrl('123'), /not playable/i)
})

test('searchSongs falls back to the next search endpoint when the first one fails', async () => {
  const calls = []
  const client = createNetEaseClient({
    searchEndpoints: ['https://first.example/search', 'https://second.example/search'],
    request: async (url) => {
      calls.push(url)
      if (url.includes('first.example')) {
        throw new Error('first endpoint failed')
      }
      return {
        data: {
          result: {
            songs: [
              {
                id: 456,
                name: 'Song B',
                dt: 200000,
                al: { name: 'Album B', picUrl: '' },
                ar: [{ name: 'Artist B' }]
              }
            ]
          }
        }
      }
    }
  })

  const tracks = await client.searchSongs('song b')

  assert.deepEqual(calls, ['https://first.example/search', 'https://second.example/search'])
  assert.equal(tracks[0].id, 'netease:456')
})

test('resolveStreamUrl falls back to the next stream endpoint when the first one fails', async () => {
  const calls = []
  const client = createNetEaseClient({
    streamEndpoints: ['https://first.example/stream', 'https://second.example/stream'],
    request: async (url) => {
      calls.push(url)
      if (url.includes('first.example')) {
        throw new Error('first stream endpoint failed')
      }
      return {
        data: {
          data: [{ id: 123, url: 'https://media.example/song-fallback.mp3' }]
        }
      }
    }
  })

  const stream = await client.resolveStreamUrl('123')

  assert.deepEqual(calls, ['https://first.example/stream', 'https://second.example/stream'])
  assert.equal(stream.url, 'https://media.example/song-fallback.mp3')
})

test('fetchLyrics searches by title and artist for local tracks without a source id', async () => {
  const calls = []
  const client = createNetEaseClient({
    searchEndpoints: ['https://search.example/cloudsearch'],
    lyricsEndpoint: 'https://lyrics.example/lyric',
    request: async (url, options) => {
      calls.push({ url, params: options?.params })
      if (url.includes('search.example')) {
        return {
          data: {
            result: {
              songs: [
                {
                  id: 789,
                  name: 'Local Song',
                  dt: 180000,
                  al: { name: 'Album', picUrl: '' },
                  ar: [{ name: 'Local Artist' }]
                }
              ]
            }
          }
        }
      }

      return {
        data: {
          lrc: {
            lyric: 'Downloaded local lyric'
          }
        }
      }
    }
  })

  const lyric = await client.fetchLyrics({
    id: 'local:1',
    sourceType: 'local',
    title: 'Local Song',
    artist: 'Local Artist',
    lyrics: ''
  })

  assert.equal(lyric, 'Downloaded local lyric')
  assert.deepEqual(calls, [
    {
      url: 'https://search.example/cloudsearch',
      params: { keywords: 'Local Song Local Artist', limit: 20 }
    },
    {
      url: 'https://lyrics.example/lyric',
      params: { id: '789' }
    }
  ])
})

test('resolveStreamUrl prefers the official NetEase player url endpoint', async () => {
  const calls = []
  const client = createNetEaseClient({
    request: async (url, options) => {
      calls.push({ url, params: options?.params })
      return {
        data: {
          data: [{ id: 123, url: 'https://media.example/song-official.mp3' }]
        }
      }
    }
  })

  const stream = await client.resolveStreamUrl('123')

  assert.equal(
    calls[0].url,
    'https://music.163.com/api/song/enhance/player/url?ids=[123]&br=320000'
  )
  assert.equal(stream.url, 'https://media.example/song-official.mp3')
})

test('fetchLyrics prefers the official NetEase lyric endpoint', async () => {
  const calls = []
  const client = createNetEaseClient({
    request: async (url, options) => {
      calls.push({ url, params: options?.params })
      return {
        data: {
          lrc: {
            lyric: '[00:00.000] Official lyric'
          }
        }
      }
    }
  })

  const lyric = await client.fetchLyrics({
    sourceTrackId: '123',
    title: 'Song',
    artist: 'Artist'
  })

  assert.equal(calls[0].url, 'https://music.163.com/api/song/lyric')
  assert.deepEqual(calls[0].params, { id: '123', lv: -1, kv: -1, tv: -1 })
  assert.equal(lyric, '[00:00.000] Official lyric')
})
