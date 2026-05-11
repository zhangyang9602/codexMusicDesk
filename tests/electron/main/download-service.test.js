const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { createDownloadService } = require('../../../electron/main/download-service')
const { createDownloadRepository } = require('../../../electron/main/download-repository')

test('download service writes a file and records completion', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-service-'))
  const libraryCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-library-'))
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
    artist: 'Artist'
  })

  assert.equal(result.status, 'ready')
  assert.equal(fs.readFileSync(result.downloadPath, 'utf8'), 'audio-bytes')

  const repository = createDownloadRepository(cacheDir)
  const saved = await repository.loadDownloadedTrack('netease:72394')
  assert.equal(saved.title, 'Song')
  assert.equal(saved.downloadStatus, 'ready')
})
