const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { createDownloadService } = require('../../../electron/main/download-service')
const { listCachedTracks } = require('../../../electron/main/library-repository')

test('completed download is visible in the cached library', async () => {
  const libraryCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-library-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-runtime-'))
  const service = createDownloadService({
    cacheDir,
    libraryCacheDir,
    resolveStreamUrl: async () => ({ url: 'https://media.example/song.mp3' }),
    fetchStream: async () => Buffer.from('audio-bytes'),
    onLibraryRefresh: async () => undefined
  })

  const result = await service.downloadTrack({
    id: 'netease:72394',
    sourceType: 'netease',
    sourceTrackId: '72394',
    title: 'Song',
    artist: 'Artist',
    album: 'Album'
  })

  const tracks = await listCachedTracks(libraryCacheDir)
  assert.equal(result.status, 'ready')
  assert.equal(tracks[0].title, 'Song')
  assert.equal(tracks[0].downloadStatus, 'ready')
})
