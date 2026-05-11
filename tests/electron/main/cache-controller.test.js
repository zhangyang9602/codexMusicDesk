const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

const { createCacheController } = require('../../../electron/main/cache-controller')

async function writeFile(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, content)
}

test('cache controller reports cache groups and clears downloads with clear all', async () => {
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-cache-'))
  const libraryCacheDir = path.join(userDataDir, 'library')
  const runtimeCacheDir = path.join(userDataDir, 'cache')
  const controller = createCacheController({
    userDataDir,
    libraryCacheDir,
    cacheDir: runtimeCacheDir
  })

  await writeFile(path.join(libraryCacheDir, 'index.json'), 'library-index')
  await writeFile(path.join(libraryCacheDir, 'scans', 'source.json'), 'scan-state')
  await writeFile(path.join(libraryCacheDir, 'artwork', 'cover.jpg'), 'cover-bytes')
  await writeFile(path.join(runtimeCacheDir, 'lyrics', 'track.json'), 'lyric-bytes')
  await writeFile(path.join(runtimeCacheDir, 'lyrics-alignment', 'track.json'), 'alignment-bytes')
  await writeFile(path.join(runtimeCacheDir, 'streams', 'track.json'), 'stream-bytes')
  await writeFile(path.join(runtimeCacheDir, 'downloads', 'records', 'track.json'), 'download-record')
  await writeFile(path.join(runtimeCacheDir, 'downloads', 'jobs', 'track.json'), 'download-job')
  await writeFile(path.join(libraryCacheDir, 'downloads', 'files', 'Song.mp3'), 'audio-bytes')

  const stats = await controller.getStats()

  assert.equal(stats.groups.library.fileCount, 2)
  assert.equal(stats.groups.artwork.fileCount, 1)
  assert.equal(stats.groups.lyrics.fileCount, 2)
  assert.equal(stats.groups.streams.fileCount, 1)
  assert.equal(stats.groups.downloads.fileCount, 3)
  assert.ok(stats.total.bytes > 0)

  await controller.clear('downloads')
  const downloadStats = await controller.getStats()

  assert.equal(downloadStats.groups.downloads.fileCount, 0)
  assert.equal(downloadStats.groups.library.fileCount, 2)

  await controller.clearAll()
  const emptyStats = await controller.getStats()

  assert.equal(emptyStats.total.fileCount, 0)
})
