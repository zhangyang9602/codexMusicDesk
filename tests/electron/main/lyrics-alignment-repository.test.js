const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createAlignmentRepository } = require('../../../electron/main/lyrics-alignment-repository')

test('saves and loads alignment payloads by track key', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-cache-'))
  const repository = createAlignmentRepository(cacheDir)

  await repository.saveAlignment('track-a', {
    trackKey: 'track-a',
    lyricHash: 'lyric-1',
    audioHash: 'audio-1',
    lines: [{ index: 0, tokens: [{ index: 0, text: 'Hello', kind: 'word', startMs: 0, endMs: 100, confidence: 1 }] }]
  })

  const loaded = await repository.loadAlignment('track-a', { lyricHash: 'lyric-1', audioHash: 'audio-1' })
  assert.equal(loaded.trackKey, 'track-a')
  assert.equal(loaded.lines[0].tokens[0].text, 'Hello')
})

test('rejects stale alignment when fingerprints change', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-cache-'))
  const repository = createAlignmentRepository(cacheDir)

  await repository.saveAlignment('track-a', {
    trackKey: 'track-a',
    lyricHash: 'lyric-1',
    audioHash: 'audio-1',
    lines: []
  })

  const loaded = await repository.loadAlignment('track-a', { lyricHash: 'lyric-2', audioHash: 'audio-1' })
  assert.equal(loaded, null)
})
