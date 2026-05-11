const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { createDownloadRepository } = require('../../../electron/main/download-repository')

test('download repository saves and loads download records', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-cache-'))
  const repository = createDownloadRepository(cacheDir)

  await repository.saveDownloadedTrack({
    trackKey: 'netease:72394',
    downloadPath: 'C:/Music/Artist - Song.mp3',
    fileName: 'Artist - Song.mp3',
    sourceTrackId: '72394',
    title: 'Song',
    artist: 'Artist',
    album: 'Album',
    downloadedAt: '2026-05-10T00:00:00.000Z'
  })

  const loaded = await repository.loadDownloadedTrack('netease:72394')
  assert.equal(loaded.fileName, 'Artist - Song.mp3')
  assert.equal(loaded.title, 'Song')
})

test('download repository stores and clears jobs', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-cache-'))
  const repository = createDownloadRepository(cacheDir)

  await repository.saveDownloadJob({
    id: 'job-1',
    trackKey: 'netease:72394',
    status: 'downloading',
    outputPath: 'C:/Music/Artist - Song.mp3',
    bytesWritten: 42,
    contentLength: 100
  })

  const active = await repository.loadDownloadJob('job-1')
  assert.equal(active.status, 'downloading')

  await repository.clearDownloadJob('job-1')
  assert.equal(await repository.loadDownloadJob('job-1'), null)
})
