const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

const { createUserMediaRepository } = require('../../../electron/main/user-media-repository')

test('user media repository loads a default document when the file is missing', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const document = await repository.load()

    assert.equal(document.version, 1)
    assert.deepEqual(document.favorites, [])
    assert.deepEqual(document.playlists, [])
    assert.equal(typeof document.updatedAt, 'string')
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('user media repository saves and removes favorites by track id', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const added = await repository.saveFavorite({
      id: 'netease:42',
      sourceType: 'netease',
      source: 'netease',
      sourceTrackId: '42',
      title: 'Song',
      artist: 'Artist',
      album: 'Album',
      coverArtUrl: 'https://example.com/cover.jpg'
    })
    assert.equal(added.favorites.length, 1)
    assert.equal(added.favorites[0].id, 'netease:42')
    assert.equal(typeof added.favorites[0].favoritedAt, 'string')

    const removed = await repository.removeFavorite('netease:42')
    assert.deepEqual(removed.favorites, [])
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('user media repository updates favorite metadata without changing favoritedAt', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const added = await repository.saveFavorite({
      id: 'local:abc',
      sourceType: 'local',
      source: 'local',
      title: 'First Title',
      artist: 'Artist',
      album: 'Album',
      downloadStatus: 'idle'
    })

    const originalTimestamp = added.favorites[0].favoritedAt

    const updated = await repository.saveFavorite({
      id: 'local:abc',
      sourceType: 'local',
      source: 'local',
      title: 'Better Title',
      artist: 'Artist',
      album: 'Album',
      downloadStatus: 'ready',
      downloadPath: 'C:\\Downloads\\song.mp3'
    })

    assert.equal(updated.favorites.length, 1)
    assert.equal(updated.favorites[0].title, 'Better Title')
    assert.equal(updated.favorites[0].downloadStatus, 'ready')
    assert.equal(updated.favorites[0].favoritedAt, originalTimestamp)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('user media repository toggles favorite presence and preserves reserved playlists', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-user-media-'))

  try {
    const repository = createUserMediaRepository({
      filePath: path.join(tempDir, 'user-media.json')
    })

    const track = {
      id: 'local:toggle',
      sourceType: 'local',
      source: 'local',
      title: 'Toggle Song',
      artist: 'Artist',
      album: 'Album'
    }

    const added = await repository.toggleFavorite(track)
    assert.equal(added.favorites.length, 1)
    assert.deepEqual(added.playlists, [])

    const removed = await repository.toggleFavorite(track)
    assert.deepEqual(removed.favorites, [])
    assert.deepEqual(removed.playlists, [])
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})
