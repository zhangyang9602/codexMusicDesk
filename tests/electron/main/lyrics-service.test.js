const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createLyricsService } = require('../../../electron/main/lyrics-service')

test('returns embedded lyrics without remote fetch', async () => {
  const service = createLyricsService({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-')),
    fetchLyrics: async () => {
      throw new Error('should not fetch')
    }
  })

  const result = await service.getLyrics({
    id: 'local:1',
    sourceType: 'local',
    title: 'Song',
    artist: 'Artist',
    lyrics: 'Embedded lyric'
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.content, 'Embedded lyric')
})

test('reads cached lyrics before remote fetch', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-'))
  const service = createLyricsService({
    cacheDir,
    fetchLyrics: async () => {
      throw new Error('should not fetch')
    }
  })

  await service.saveLyrics({
    trackKey: 'netease:1',
    source: 'netease',
    content: 'Cached lyric'
  })

  const result = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.content, 'Cached lyric')
})

test('fetches and caches lyrics when cache misses', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-'))
  const service = createLyricsService({
    cacheDir,
    fetchLyrics: async () => 'Fetched lyric'
  })

  const result = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.content, 'Fetched lyric')

  const cached = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(cached.content, 'Fetched lyric')
})

test('returns alignment when lyrics are already available and alignment is requested', async () => {
  const service = createLyricsService({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-')),
    alignLyrics: async (track) => ({
      status: 'ready',
      trackKey: track.id,
      lyricHash: 'hash',
      audioHash: 'audio',
      lines: [{ index: 0, tokens: [{ index: 0, text: 'Embedded', kind: 'word', startMs: 0, endMs: 120, confidence: 1 }] }]
    })
  })

  const result = await service.getLyrics({
    id: 'track-1',
    sourceType: 'local',
    title: 'Song',
    artist: 'Artist',
    includeAlignment: true,
    lyrics: 'Embedded lyric'
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.alignment.lines[0].tokens[0].text, 'Embedded')
})

test('returns failed status when lyric fetch fails', async () => {
  const service = createLyricsService({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-cache-')),
    fetchLyrics: async () => {
      throw new Error('lyrics unavailable')
    }
  })

  const result = await service.getLyrics({
    id: 'netease:1',
    sourceType: 'netease',
    sourceTrackId: '1',
    title: 'Song',
    artist: 'Artist',
    lyrics: ''
  })

  assert.equal(result.status, 'failed')
  assert.match(result.errorMessage, /lyrics unavailable/)
})
