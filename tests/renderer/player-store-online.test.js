const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadPlayerStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/playerStore.js')).href
  return import(moduleUrl)
}

test('player store resolves online stream URLs before play', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let resolvedTrack = null
  global.window = {
    api: {
      player: {
        getState: async () => ({}),
        play: async (track) => ({
          currentTrack: track,
          currentIndex: 0,
          queue: [track],
          isPlaying: true,
          volume: 0.8,
          position: 0,
          duration: 0
        }),
        loadQueue: async (queue, startIndex) => ({
          currentTrack: queue[startIndex],
          currentIndex: startIndex,
          queue,
          isPlaying: false,
          volume: 0.8,
          position: 0,
          duration: 0
        })
      },
      online: {
        resolveStreamUrl: async (track) => {
          resolvedTrack = track
          return { url: 'https://media.example/song.mp3', expiresAt: null }
        },
        getLyrics: async () => ({
          status: 'ready',
          content: 'Lyric text',
          errorMessage: ''
        }),
        retryLyrics: async () => ({
          status: 'ready',
          content: 'Lyric text',
          errorMessage: ''
        })
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.play({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    streamUrl: ''
  })

  assert.equal(resolvedTrack.sourceTrackId, '1')
  assert.equal(store.currentTrack.streamUrl, 'https://media.example/song.mp3')
  assert.equal(store.currentTrack.lyrics, 'Lyric text')
  assert.equal(store.currentTrack.lyricsStatus, 'ready')

  delete global.window
})

test('player store retries lyrics for current track', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let retriedTrack = null
  global.window = {
    api: {
      player: {
        getState: async () => ({})
      },
      online: {
        resolveStreamUrl: async () => ({ url: '', expiresAt: null }),
        getLyrics: async () => ({
          status: 'failed',
          content: '',
          errorMessage: 'lyrics unavailable'
        }),
        retryLyrics: async (track) => {
          retriedTrack = track
          return {
            status: 'ready',
            content: 'Retried lyric',
            errorMessage: ''
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.currentTrack = {
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: '',
    lyricsStatus: 'failed',
    lyricsError: 'lyrics unavailable'
  }

  await store.retryLyrics()

  assert.equal(retriedTrack.id, 'netease:1')
  assert.equal(store.currentTrack.lyrics, 'Retried lyric')
  assert.equal(store.currentTrack.lyricsStatus, 'ready')

  delete global.window
})

test('player store retries lyrics with a cloned current track payload', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let retriedTrack = null
  const reactiveLikeTrack = new Proxy(
    {
      id: 'netease:1',
      sourceType: 'netease',
      sourceTrackId: '1',
      title: 'Song',
      artist: 'Artist',
      lyrics: '',
      lyricsStatus: 'failed',
      lyricsError: 'lyrics unavailable'
    },
    {}
  )

  global.window = {
    api: {
      player: {
        getState: async () => ({})
      },
      online: {
        resolveStreamUrl: async () => ({ url: '', expiresAt: null }),
        getLyrics: async () => ({
          status: 'failed',
          content: '',
          errorMessage: 'lyrics unavailable'
        }),
        retryLyrics: async (track) => {
          retriedTrack = structuredClone(track)
          return {
            status: 'ready',
            content: 'Retried lyric',
            errorMessage: ''
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.currentTrack = reactiveLikeTrack

  await store.retryLyrics()

  assert.equal(retriedTrack.id, 'netease:1')
  assert.equal(store.currentTrack.lyrics, 'Retried lyric')
  assert.equal(store.currentTrack.lyricsStatus, 'ready')

  delete global.window
})

test('player store downloads lyrics for a selected local cover track', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let lyricsTrack = null
  global.window = {
    api: {
      player: {
        getState: async () => ({})
      },
      online: {
        resolveStreamUrl: async () => ({ url: '', expiresAt: null }),
        getLyrics: async (track) => {
          lyricsTrack = track
          return {
            status: 'ready',
            content: 'Downloaded lyric for local song',
            errorMessage: ''
          }
        },
        retryLyrics: async (track) => {
          lyricsTrack = track
          return {
            status: 'ready',
            content: 'Downloaded lyric for local song',
            errorMessage: ''
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.showLyricsForTrack({
    id: 'local:1',
    sourceType: 'local',
    title: 'Local Song',
    artist: 'Local Artist',
    lyrics: '',
    lyricsStatus: 'idle'
  })

  assert.equal(lyricsTrack.id, 'local:1')
  assert.equal(store.lyricsPanelTrack.lyrics, 'Downloaded lyric for local song')
  assert.equal(store.lyricsPanelTrack.lyricsStatus, 'ready')

  delete global.window
})

test('player store uses embedded lyrics for selected cover track and keeps alignment local', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let lyricCalls = 0
  global.window = {
    api: {
      player: {
        getState: async () => ({})
      },
      online: {
        resolveStreamUrl: async () => ({ url: '', expiresAt: null }),
        getLyrics: async () => {
          lyricCalls += 1
          return {
            status: 'ready',
            content: 'Embedded lyric',
            errorMessage: '',
            alignment: {
              status: 'ready',
              trackKey: 'local:2',
              lyricHash: 'hash',
              audioHash: 'audio',
              lines: [{ index: 0, tokens: [{ index: 0, text: 'Embedded', kind: 'word', startMs: 0, endMs: 120, confidence: 1 }] }]
            }
          }
        },
        retryLyrics: async () => {
          lyricCalls += 1
          return { status: 'ready', content: 'Embedded lyric', errorMessage: '' }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.showLyricsForTrack({
    id: 'local:2',
    sourceType: 'local',
    title: 'Embedded Song',
    artist: 'Artist',
    lyrics: 'Embedded lyric',
    lyricsStatus: 'ready'
  })

  assert.equal(lyricCalls, 1)
  assert.equal(store.lyricsPanelTrack.lyrics, 'Embedded lyric')
  assert.equal(store.lyricsPanelTrack.lyricsStatus, 'ready')
  assert.equal(store.lyricsPanelTrack.lyricsAlignment.lines[0].tokens[0].text, 'Embedded')

  delete global.window
})

test('player store strips reactive lyric alignment before requesting embedded lyric alignment', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let lyricsTrack = null
  const reactiveAlignment = new Proxy(
    {
      status: 'ready',
      lines: []
    },
    {}
  )

  global.window = {
    api: {
      player: {
        getState: async () => ({})
      },
      online: {
        resolveStreamUrl: async () => ({ url: '', expiresAt: null }),
        getLyrics: async (track) => {
          lyricsTrack = structuredClone(track)
          return {
            status: 'ready',
            content: 'Embedded lyric',
            errorMessage: '',
            alignment: null
          }
        },
        retryLyrics: async () => ({ status: 'ready', content: 'Embedded lyric', errorMessage: '' })
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.showLyricsForTrack({
    id: 'local:alignment-proxy',
    sourceType: 'local',
    title: 'Embedded Song',
    artist: 'Artist',
    lyrics: 'Embedded lyric',
    lyricsStatus: 'ready',
    lyricsAlignment: reactiveAlignment
  })

  assert.equal(lyricsTrack.id, 'local:alignment-proxy')
  assert.equal(lyricsTrack.lyricsAlignment, null)
  assert.equal(store.lyricsPanelTrack.lyrics, 'Embedded lyric')

  delete global.window
})

test('player store resolves the next online stream when a track completes', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let resolvedTrack = null
  const queue = [
    {
      id: 'netease:1',
      sourceType: 'netease',
      sourceTrackId: '1',
      title: 'First Song',
      streamUrl: 'https://media.example/first.mp3'
    },
    {
      id: 'netease:2',
      sourceType: 'netease',
      sourceTrackId: '2',
      title: 'Second Song',
      streamUrl: ''
    }
  ]

  global.window = {
    api: {
      player: {
        completeTrack: async () => ({
          currentTrack: queue[1],
          currentIndex: 1,
          queue,
          isPlaying: true,
          volume: 0.8,
          position: 0,
          duration: 0
        })
      },
      online: {
        resolveStreamUrl: async (track) => {
          resolvedTrack = track
          return { url: 'https://media.example/second.mp3', expiresAt: null }
        },
        getLyrics: async () => ({
          status: 'ready',
          content: 'Second lyric',
          errorMessage: ''
        }),
        retryLyrics: async () => ({
          status: 'ready',
          content: 'Second lyric',
          errorMessage: ''
        })
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.completeTrack()

  assert.equal(resolvedTrack.sourceTrackId, '2')
  assert.equal(store.currentTrack.id, 'netease:2')
  assert.equal(store.currentTrack.streamUrl, 'https://media.example/second.mp3')
  assert.equal(store.currentTrack.lyrics, 'Second lyric')
  assert.equal(store.queue[1].streamUrl, 'https://media.example/second.mp3')

  delete global.window
})

test('player store hydrates incoming online playback snapshots before applying them', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let stateChangedListener = null
  let resolvedTrack = null

  global.window = {
    api: {
      player: {
        onStateChanged: (listener) => {
          stateChangedListener = listener
          return () => {}
        }
      },
      online: {
        resolveStreamUrl: async (track) => {
          resolvedTrack = track
          return { url: 'https://media.example/second.mp3', expiresAt: null }
        },
        getLyrics: async () => ({
          status: 'ready',
          content: 'Second lyric',
          errorMessage: ''
        }),
        retryLyrics: async () => ({
          status: 'ready',
          content: 'Second lyric',
          errorMessage: ''
        })
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.subscribeToPlayer()

  await stateChangedListener({
    currentTrack: {
      id: 'netease:2',
      sourceType: 'netease',
      sourceTrackId: '2',
      title: 'Second Song',
      streamUrl: ''
    },
    currentIndex: 1,
    queue: [
      {
        id: 'netease:1',
        sourceType: 'netease',
        sourceTrackId: '1',
        title: 'First Song',
        streamUrl: 'https://media.example/first.mp3'
      },
      {
        id: 'netease:2',
        sourceType: 'netease',
        sourceTrackId: '2',
        title: 'Second Song',
        streamUrl: ''
      }
    ],
    isPlaying: true,
    volume: 0.8,
    position: 0,
    duration: 0
  })

  assert.equal(resolvedTrack.sourceTrackId, '2')
  assert.equal(store.currentTrack.streamUrl, 'https://media.example/second.mp3')
  assert.equal(store.currentTrack.lyrics, 'Second lyric')
  assert.equal(store.queue[1].streamUrl, 'https://media.example/second.mp3')

  delete global.window
})

test('player store resolves online streams when skipping to the next track', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let resolvedTrack = null
  const queue = [
    {
      id: 'netease:1',
      sourceType: 'netease',
      sourceTrackId: '1',
      title: 'First Song',
      streamUrl: 'https://media.example/first.mp3'
    },
    {
      id: 'netease:2',
      sourceType: 'netease',
      sourceTrackId: '2',
      title: 'Second Song',
      streamUrl: ''
    }
  ]

  global.window = {
    api: {
      player: {
        next: async () => ({
          currentTrack: queue[1],
          currentIndex: 1,
          queue,
          isPlaying: true,
          volume: 0.8,
          position: 0,
          duration: 0
        })
      },
      online: {
        resolveStreamUrl: async (track) => {
          resolvedTrack = track
          return { url: 'https://media.example/second.mp3', expiresAt: null }
        },
        getLyrics: async () => ({
          status: 'ready',
          content: 'Second lyric',
          errorMessage: ''
        }),
        retryLyrics: async () => ({
          status: 'ready',
          content: 'Second lyric',
          errorMessage: ''
        })
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()

  await store.next()

  assert.equal(resolvedTrack.sourceTrackId, '2')
  assert.equal(store.currentTrack.streamUrl, 'https://media.example/second.mp3')
  assert.equal(store.queue[1].streamUrl, 'https://media.example/second.mp3')

  delete global.window
})

test('player store downloads lyrics for the next local track when lyrics panel is open', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  let lyricsTrack = null
  const queue = [
    {
      id: 'local:1',
      sourceType: 'local',
      title: 'First Song',
      artist: 'Artist',
      lyrics: 'First lyric',
      lyricsStatus: 'ready'
    },
    {
      id: 'local:2',
      sourceType: 'local',
      title: 'Second Song',
      artist: 'Artist',
      lyrics: '',
      lyricsStatus: 'idle'
    }
  ]

  global.window = {
    api: {
      player: {
        next: async () => ({
          currentTrack: queue[1],
          currentIndex: 1,
          queue,
          isPlaying: true,
          volume: 0.8,
          position: 0,
          duration: 0
        })
      },
      online: {
        resolveStreamUrl: async () => ({ url: '', expiresAt: null }),
        getLyrics: async (track) => {
          lyricsTrack = track
          return {
            status: 'ready',
            content: 'Downloaded second lyric',
            errorMessage: ''
          }
        },
        retryLyrics: async (track) => {
          lyricsTrack = track
          return {
            status: 'ready',
            content: 'Downloaded second lyric',
            errorMessage: ''
          }
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.currentTrack = queue[0]
  store.lyricsPanelTrack = queue[0]

  await store.next()

  assert.equal(lyricsTrack.id, 'local:2')
  assert.equal(store.currentTrack.id, 'local:2')
  assert.equal(store.currentTrack.lyrics, 'Downloaded second lyric')
  assert.equal(store.lyricsPanelTrack.lyrics, 'Downloaded second lyric')

  delete global.window
})

test('player store preserves hydrated current track metadata during progress updates', async () => {
  const { createPinia, setActivePinia } = await import('pinia')

  global.window = {
    api: {
      player: {
        onStateChanged: (listener) => {
          global.__playerStateListener = listener
          return () => {}
        }
      },
      online: {
        resolveStreamUrl: async () => {
          throw new Error('should not refetch stream url for same-track updates')
        },
        getLyrics: async () => {
          throw new Error('should not refetch lyrics for same-track updates')
        },
        retryLyrics: async () => {
          throw new Error('should not retry lyrics for same-track updates')
        }
      }
    }
  }

  setActivePinia(createPinia())
  const { usePlayerStore } = await loadPlayerStoreModule()
  const store = usePlayerStore()
  store.currentTrack = {
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    streamUrl: 'https://media.example/song.mp3',
    lyrics: 'Loaded lyric',
    lyricsStatus: 'ready',
    lyricsError: ''
  }

  store.subscribeToPlayer()
  await global.__playerStateListener({
    currentTrack: {
      id: 'netease:1',
      sourceType: 'netease',
      sourceTrackId: '1',
      title: 'Song',
      artist: 'Artist',
      streamUrl: '',
      lyrics: '',
      lyricsStatus: 'idle',
      lyricsError: ''
    },
    currentIndex: 0,
    queue: [
      {
        id: 'netease:1',
        sourceType: 'netease',
        sourceTrackId: '1',
        title: 'Song',
        artist: 'Artist',
        streamUrl: ''
      }
    ],
    isPlaying: true,
    volume: 0.8,
    position: 12.5,
    duration: 180
  })

  assert.equal(store.currentTrack.lyrics, 'Loaded lyric')
  assert.equal(store.currentTrack.streamUrl, 'https://media.example/song.mp3')
  assert.equal(store.position, 12.5)

  delete global.__playerStateListener
  delete global.window
})
