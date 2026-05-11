const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createStreamResolver } = require('../../../../electron/main/online/stream-resolver')

test('returns cached stream url before hitting network', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream-cache-'))
  fs.mkdirSync(path.join(cacheDir, 'streams'), { recursive: true })
  fs.writeFileSync(
    path.join(cacheDir, 'streams', encodeURIComponent('netease:72394') + '.json'),
    JSON.stringify({
      trackKey: 'netease:72394',
      url: 'https://cache.example/song.mp3',
      sourceEndpoint: 'cache',
      fetchedAt: '2026-05-10T10:00:00.000Z',
      lastValidatedAt: '2026-05-10T10:00:00.000Z'
    })
  )

  const resolver = createStreamResolver({
    cacheDir,
    neteaseClient: {
      resolveStreamUrl: async () => {
        throw new Error('network should not be called')
      }
    }
  })

  const result = await resolver.resolve({ sourceType: 'netease', sourceTrackId: '72394' })

  assert.equal(result.url, 'https://cache.example/song.mp3')
  assert.equal(result.fromCache, true)
})

test('forceRefresh ignores cache and overwrites it with a fresh url', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream-cache-'))
  const resolver = createStreamResolver({
    cacheDir,
    neteaseClient: {
      resolveStreamUrl: async () => ({
        url: 'https://fresh.example/song.mp3',
        sourceEndpoint: 'https://fresh.example/song/url'
      })
    }
  })

  const result = await resolver.resolve(
    { sourceType: 'netease', sourceTrackId: '72394', title: '天后', artist: '陈势安' },
    { forceRefresh: true }
  )

  assert.equal(result.url, 'https://fresh.example/song.mp3')
  assert.equal(result.fromCache, false)
})
