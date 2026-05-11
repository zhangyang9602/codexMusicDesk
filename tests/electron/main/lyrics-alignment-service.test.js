const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createLyricsAlignmentService } = require('../../../electron/main/lyrics-alignment-service')

test('generates token alignment for timestamped lyrics and reuses the cache', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-service-'))
  const service = createLyricsAlignmentService({ cacheDir })
  const track = {
    id: 'track-a',
    path: '/music/track-a.mp3',
    duration: 20,
    lyrics: '[00:00.000]Hello world\n[00:10.000]Second line'
  }

  const first = await service.getAlignment(track)
  assert.equal(first.status, 'ready')
  assert.equal(first.lines[0].tokens[0].text, 'Hello')
  assert.ok(first.lines[0].tokens.length > 0)

  const second = await service.getAlignment(track)
  assert.equal(second.status, 'ready')
  assert.equal(second.lines[0].tokens[0].text, 'Hello')
  assert.equal(second.lyricHash, first.lyricHash)
})

test('invalidates alignment when lyrics change', async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alignment-service-'))
  const service = createLyricsAlignmentService({ cacheDir })

  const first = await service.getAlignment({
    id: 'track-a',
    path: '/music/track-a.mp3',
    duration: 20,
    lyrics: '[00:00.000]Hello'
  })
  const second = await service.getAlignment({
    id: 'track-a',
    path: '/music/track-a.mp3',
    duration: 20,
    lyrics: '[00:00.000]Goodbye'
  })

  assert.notEqual(second.lyricHash, first.lyricHash)
  assert.equal(second.lines[0].tokens[0].text, 'Goodbye')
})
