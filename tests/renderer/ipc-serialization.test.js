const test = require('node:test')
const assert = require('node:assert/strict')

function serializeTrack(track = {}) {
  return {
    id: track.id || '',
    source: track.source || '',
    extension: track.extension || '',
    path: track.path || '',
    fileName: track.fileName || '',
    fileSize: Number.isFinite(track.fileSize) ? track.fileSize : 0,
    mtimeMs: Number.isFinite(track.mtimeMs) ? track.mtimeMs : 0,
    contentHash: track.contentHash || '',
    lastParsedAt: track.lastParsedAt || '',
    title: track.title || '',
    artist: track.artist || '',
    album: track.album || '',
    albumArtist: track.albumArtist || '',
    composer: track.composer || '',
    genre: Array.isArray(track.genre) ? [...track.genre] : [],
    year: Number.isInteger(track.year) ? track.year : null,
    trackNumber: Number.isInteger(track.trackNumber) ? track.trackNumber : null,
    discNumber: Number.isInteger(track.discNumber) ? track.discNumber : null,
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    bitrate: Number.isFinite(track.bitrate) ? track.bitrate : null,
    sampleRate: Number.isFinite(track.sampleRate) ? track.sampleRate : null,
    lyrics: track.lyrics || '',
    comment: track.comment || '',
    coverArtType: track.coverArtType || '',
    coverArtHash: track.coverArtHash || '',
    coverArtPath: track.coverArtPath || ''
  }
}

test('serialized track queue is structured-clone safe', () => {
  const reactiveLikeTrack = new Proxy(
    {
      id: 'local:1',
      title: 'Song',
      artist: 'Artist',
      genre: ['Pop'],
      duration: 180,
      path: 'C:\\Music\\Song.mp3'
    },
    {}
  )

  assert.throws(() => structuredClone([reactiveLikeTrack]), /could not be cloned/i)

  const serializedQueue = [serializeTrack(reactiveLikeTrack)]

  assert.doesNotThrow(() => structuredClone(serializedQueue))
  assert.deepEqual(serializedQueue[0].genre, ['Pop'])
})
