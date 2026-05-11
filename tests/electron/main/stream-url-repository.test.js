const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  createStreamTrackKey,
  loadStreamUrlRecord,
  saveStreamUrlRecord
} = require('../../../electron/main/stream-url-repository')

test('saves and loads a stream url record by track key', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stream-cache-'))
  const record = {
    trackKey: 'netease:72394',
    url: 'https://media.example/song.mp3',
    sourceEndpoint: 'https://endpoint.example/song/url',
    fetchedAt: '2026-05-10T10:00:00.000Z',
    lastValidatedAt: '2026-05-10T10:00:00.000Z'
  }

  await saveStreamUrlRecord(cacheDir, record)
  const loaded = await loadStreamUrlRecord(cacheDir, 'netease:72394')

  assert.deepEqual(loaded, record)
})

test('createStreamTrackKey prefers sourceTrackId', () => {
  const trackKey = createStreamTrackKey({
    sourceType: 'netease',
    sourceTrackId: '72394',
    title: '天后',
    artist: '陈势安'
  })

  assert.equal(trackKey, 'netease:72394')
})
