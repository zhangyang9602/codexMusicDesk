const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { scanLibrary } = require('../../../electron/main/library')

test('scanLibrary returns supported audio files recursively with parsed metadata', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-'))
  const nestedDir = path.join(rootDir, 'favorites')
  fs.mkdirSync(nestedDir)

  fs.writeFileSync(path.join(rootDir, 'Artist One - Sunrise.mp3'), '')
  fs.writeFileSync(path.join(nestedDir, 'Artist Two - Midnight.flac'), '')
  fs.writeFileSync(path.join(rootDir, 'notes.txt'), 'ignore me')

  const tracks = await scanLibrary(rootDir)

  assert.equal(tracks.length, 2)
  assert.deepEqual(
    tracks.map((track) => ({
      title: track.title,
      artist: track.artist,
      extension: track.extension
    })),
    [
      { title: 'Sunrise', artist: 'Artist One', extension: '.mp3' },
      { title: 'Midnight', artist: 'Artist Two', extension: '.flac' }
    ]
  )
  assert.ok(tracks.every((track) => track.id.startsWith('local:')))

  fs.rmSync(rootDir, { recursive: true, force: true })
})

test('scanLibrary returns an empty list for a missing folder', async () => {
  const missingDir = path.join(os.tmpdir(), `missing-library-${Date.now()}`)
  const tracks = await scanLibrary(missingDir)

  assert.deepEqual(tracks, [])
})

test('scanLibrary prefers embedded metadata and exposes duration', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-meta-'))
  const filePath = path.join(rootDir, 'Fallback Artist - Fallback Title.mp3')

  fs.writeFileSync(filePath, 'fake mp3 payload')

  try {
    const tracks = await scanLibrary(rootDir, {
      parseAudioMetadata: async () => ({
        common: {
          title: 'Embedded Title',
          artist: 'Embedded Artist',
          album: 'Embedded Album',
          albumartist: 'Embedded Album Artist',
          composer: ['Embedded Composer'],
          genre: ['Synthwave', 'Electronic'],
          year: 2024,
          track: { no: 7 },
          disk: { no: 2 },
          comment: ['Primary comment'],
          lyrics: ['Line one', 'Line two']
        },
        format: {
          duration: 245.5,
          bitrate: 320000,
          sampleRate: 44100
        }
      })
    })

    assert.equal(tracks.length, 1)
    assert.equal(
      tracks[0].contentHash,
      crypto.createHash('sha1').update(fs.readFileSync(filePath)).digest('hex')
    )
    assert.equal(tracks[0].title, 'Embedded Title')
    assert.equal(tracks[0].artist, 'Embedded Artist')
    assert.equal(tracks[0].album, 'Embedded Album')
    assert.equal(tracks[0].albumArtist, 'Embedded Album Artist')
    assert.equal(tracks[0].composer, 'Embedded Composer')
    assert.deepEqual(tracks[0].genre, ['Synthwave', 'Electronic'])
    assert.equal(tracks[0].year, 2024)
    assert.equal(tracks[0].trackNumber, 7)
    assert.equal(tracks[0].discNumber, 2)
    assert.equal(tracks[0].comment, 'Primary comment')
    assert.equal(tracks[0].lyrics, 'Line one\nLine two')
    assert.equal(tracks[0].duration, 245.5)
    assert.equal(tracks[0].bitrate, 320000)
    assert.equal(tracks[0].sampleRate, 44100)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
  }
})

test('scanLibrary falls back when embedded metadata is missing', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-fallback-'))
  const filePath = path.join(rootDir, 'Fallback Artist - Fallback Title.mp3')

  fs.writeFileSync(filePath, 'fake mp3 payload')

  try {
    const tracks = await scanLibrary(rootDir, {
      parseAudioMetadata: async () => ({
        common: {},
        format: {}
      })
    })

    assert.equal(tracks.length, 1)
    assert.equal(tracks[0].title, 'Fallback Title')
    assert.equal(tracks[0].artist, 'Fallback Artist')
    assert.equal(tracks[0].album, path.basename(rootDir))
    assert.equal(tracks[0].duration, 0)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
  }
})

test('scanLibrary caches embedded artwork and prefers it over folder art', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-embedded-art-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-art-cache-'))
  const filePath = path.join(rootDir, 'Artist - Artwork Song.mp3')
  const folderArtPath = path.join(rootDir, 'cover.jpg')
  const embeddedArtwork = Buffer.from('embedded-artwork-binary')

  fs.writeFileSync(filePath, 'fake mp3 payload')
  fs.writeFileSync(folderArtPath, 'folder artwork should not win')

  try {
    const tracks = await scanLibrary(rootDir, {
      artworkCacheDir: cacheDir,
      parseAudioMetadata: async () => ({
        common: {
          picture: [
            {
              data: embeddedArtwork,
              format: 'image/png'
            }
          ]
        },
        format: {}
      })
    })

    const expectedHash = crypto.createHash('sha1').update(embeddedArtwork).digest('hex')

    assert.equal(tracks.length, 1)
    assert.equal(tracks[0].coverArtType, 'embedded')
    assert.equal(tracks[0].coverArtHash, expectedHash)
    assert.equal(path.extname(tracks[0].coverArtPath), '.png')
    assert.deepEqual(fs.readFileSync(tracks[0].coverArtPath), embeddedArtwork)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(cacheDir, { recursive: true, force: true })
  }
})

test('scanLibrary falls back to folder artwork when embedded artwork is missing', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-folder-art-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-folder-cache-'))
  const filePath = path.join(rootDir, 'Artist - Folder Artwork Song.mp3')
  const folderArtwork = Buffer.from('folder-artwork-binary')
  const folderArtPath = path.join(rootDir, 'folder.png')

  fs.writeFileSync(filePath, 'fake mp3 payload')
  fs.writeFileSync(folderArtPath, folderArtwork)

  try {
    const tracks = await scanLibrary(rootDir, {
      artworkCacheDir: cacheDir,
      parseAudioMetadata: async () => ({
        common: {},
        format: {}
      })
    })

    const expectedHash = crypto.createHash('sha1').update(folderArtwork).digest('hex')

    assert.equal(tracks.length, 1)
    assert.equal(tracks[0].coverArtType, 'folder')
    assert.equal(tracks[0].coverArtHash, expectedHash)
    assert.equal(path.extname(tracks[0].coverArtPath), '.png')
    assert.deepEqual(fs.readFileSync(tracks[0].coverArtPath), folderArtwork)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(cacheDir, { recursive: true, force: true })
  }
})

test('scanLibrary reuses cached metadata for unchanged files', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-cache-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-index-'))
  const filePath = path.join(rootDir, 'Artist - Cached Song.mp3')
  let parseCount = 0

  fs.writeFileSync(filePath, 'fake mp3 payload')

  try {
    const firstScan = await scanLibrary(rootDir, {
      cacheDir,
      parseAudioMetadata: async () => {
        parseCount += 1
        return {
          common: {
            title: 'Parsed Once',
            artist: 'Parser Artist'
          },
          format: {
            duration: 111
          }
        }
      }
    })

    const secondScan = await scanLibrary(rootDir, {
      cacheDir,
      parseAudioMetadata: async () => {
        parseCount += 1
        return {
          common: {
            title: 'Should Not Be Used'
          },
          format: {
            duration: 222
          }
        }
      }
    })

    assert.equal(parseCount, 1)
    assert.equal(firstScan[0].title, 'Parsed Once')
    assert.equal(secondScan[0].title, 'Parsed Once')
    assert.equal(secondScan[0].duration, 111)
    assert.equal(secondScan[0].contentHash, firstScan[0].contentHash)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(cacheDir, { recursive: true, force: true })
  }
})

test('scanLibrary reparses cached files when their fingerprint changes', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-cache-update-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-index-update-'))
  const filePath = path.join(rootDir, 'Artist - Updated Song.mp3')
  let parseCount = 0

  fs.writeFileSync(filePath, 'first payload')

  try {
    await scanLibrary(rootDir, {
      cacheDir,
      parseAudioMetadata: async () => {
        parseCount += 1
        return {
          common: {
            title: 'Before Update'
          },
          format: {}
        }
      }
    })

    fs.writeFileSync(filePath, 'changed payload with a different size')

    const tracks = await scanLibrary(rootDir, {
      cacheDir,
      parseAudioMetadata: async () => {
        parseCount += 1
        return {
          common: {
            title: 'After Update'
          },
          format: {}
        }
      }
    })

    assert.equal(parseCount, 2)
    assert.equal(tracks[0].title, 'After Update')
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(cacheDir, { recursive: true, force: true })
  }
})

test('scanLibrary emits progress, batch, and complete callbacks during a scan', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-events-'))
  const filePath = path.join(rootDir, 'Artist - Event Song.mp3')
  const progressEvents = []
  const batchEvents = []
  const completeEvents = []

  fs.writeFileSync(filePath, 'fake mp3 payload')

  try {
    const tracks = await scanLibrary(rootDir, {
      parseAudioMetadata: async () => ({
        common: {
          title: 'Event Song'
        },
        format: {}
      }),
      onProgress: (payload) => progressEvents.push(payload),
      onBatch: (payload) => batchEvents.push(payload),
      onComplete: (summary) => completeEvents.push(summary)
    })

    assert.equal(tracks.length, 1)
    assert.equal(progressEvents[0].phase, 'discovered')
    assert.equal(progressEvents.at(-1).phase, 'parsed')
    assert.equal(batchEvents.length, 1)
    assert.equal(batchEvents[0].mode, 'parsed')
    assert.equal(batchEvents[0].tracks[0].title, 'Event Song')
    assert.equal(completeEvents.length, 1)
    assert.equal(completeEvents[0].discovered, 1)
    assert.equal(completeEvents[0].parsed, 1)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
  }
})

test('scanLibrary falls back to a default cover when no embedded or folder artwork exists', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-default-art-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-default-cache-'))
  const fallbackDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-fallback-cover-'))
  const filePath = path.join(rootDir, 'Artist - Default Cover Song.mp3')
  const fallbackCoverPath = path.join(fallbackDir, 'default-cover.png')
  const fallbackArtwork = Buffer.from('default-cover-binary')

  fs.writeFileSync(filePath, 'fake mp3 payload')
  fs.writeFileSync(fallbackCoverPath, fallbackArtwork)

  try {
    const tracks = await scanLibrary(rootDir, {
      artworkCacheDir: cacheDir,
      fallbackCoverPath,
      parseAudioMetadata: async () => ({
        common: {},
        format: {}
      })
    })

    const expectedHash = crypto.createHash('sha1').update(fallbackArtwork).digest('hex')

    assert.equal(tracks.length, 1)
    assert.equal(tracks[0].coverArtType, 'fallback')
    assert.equal(tracks[0].coverArtHash, expectedHash)
    assert.equal(path.extname(tracks[0].coverArtPath), '.png')
    assert.deepEqual(fs.readFileSync(tracks[0].coverArtPath), fallbackArtwork)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(cacheDir, { recursive: true, force: true })
    fs.rmSync(fallbackDir, { recursive: true, force: true })
  }
})

test('scanLibrary emits an error callback when metadata parsing fails', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-error-events-'))
  const filePath = path.join(rootDir, 'Artist - Broken Song.mp3')
  const errors = []

  fs.writeFileSync(filePath, 'fake mp3 payload')

  try {
    const tracks = await scanLibrary(rootDir, {
      parseAudioMetadata: async () => {
        throw new Error('metadata exploded')
      },
      onError: (payload) => errors.push(payload)
    })

    assert.equal(tracks.length, 1)
    assert.equal(errors.length, 1)
    assert.equal(errors[0].filePath, filePath)
    assert.match(errors[0].message, /metadata exploded/)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
  }
})

test('scanLibrary persists source-level scan state for each root path', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-source-state-'))
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-source-cache-'))
  const filePath = path.join(rootDir, 'Artist - Source State Song.mp3')

  fs.writeFileSync(filePath, 'fake mp3 payload')

  try {
    const tracks = await scanLibrary(rootDir, {
      cacheDir,
      parseAudioMetadata: async () => ({
        common: {
          title: 'Source State Song'
        },
        format: {}
      })
    })

    const sourceId = tracks.summary.sourceId
    const scanStatePath = path.join(cacheDir, 'scans', `${sourceId}.json`)
    const scanState = JSON.parse(fs.readFileSync(scanStatePath, 'utf8'))

    assert.equal(typeof sourceId, 'string')
    assert.equal(scanState.rootPath, rootDir)
    assert.equal(scanState.trackCount, 1)
    assert.equal(scanState.status, 'complete')
    assert.equal(scanState.lastSummary.discovered, 1)
    assert.equal(scanState.lastSummary.parsed, 1)
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true })
    fs.rmSync(cacheDir, { recursive: true, force: true })
  }
})
