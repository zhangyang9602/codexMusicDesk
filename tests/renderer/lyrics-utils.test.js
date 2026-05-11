const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadLyricsUtils() {
  return import(pathToFileURL(path.join(process.cwd(), 'src/renderer/utils/lyrics.js')).href)
}

test('parseLyrics keeps LRC timestamps and plain fallback lines', async () => {
  const { parseLyrics } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Intro\n[00:10.000]Verse\nPlain line')

  assert.deepEqual(lines, [
    { index: 0, timeMs: 0, text: 'Intro' },
    { index: 1, timeMs: 10000, text: 'Verse' },
    { index: 2, timeMs: null, text: 'Plain line' }
  ])
})

test('getActiveLyricIndex picks the last line at or before the current position', async () => {
  const { parseLyrics, getActiveLyricIndex } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Intro\n[00:10.000]Verse\n[00:20.000]Hook')

  assert.equal(getActiveLyricIndex(lines, 0), 0)
  assert.equal(getActiveLyricIndex(lines, 9.9), 0)
  assert.equal(getActiveLyricIndex(lines, 10), 1)
  assert.equal(getActiveLyricIndex(lines, 21), 2)
})

test('getActiveLyricIndex can use aligned line timing for plain lyrics', async () => {
  const { parseLyrics, getActiveLyricIndex } = await loadLyricsUtils()
  const lines = parseLyrics('Hello world\nSecond line')
  const alignment = {
    lines: [
      {
        index: 0,
        tokens: [
          { index: 0, text: 'Hello', kind: 'word', startMs: 0, endMs: 600, confidence: 1 }
        ]
      },
      {
        index: 1,
        tokens: [
          { index: 0, text: 'Second', kind: 'word', startMs: 600, endMs: 1200, confidence: 1 }
        ]
      }
    ]
  }

  assert.equal(getActiveLyricIndex(lines, 0.2, alignment), 0)
  assert.equal(getActiveLyricIndex(lines, 0.9, alignment), 1)
})

test('getLyricLineCharacters marks sung characters from line timing', async () => {
  const { parseLyrics, getLyricLineCharacters } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Hello\n[00:10.000]Verse')

  assert.deepEqual(getLyricLineCharacters(lines, 0, 5), [
    { index: 0, text: 'H', isSung: true, fillRatio: 1, glowRatio: 1 },
    { index: 1, text: 'e', isSung: true, fillRatio: 1, glowRatio: 1 },
    { index: 2, text: 'l', isSung: false, fillRatio: 0.5, glowRatio: 1 },
    { index: 3, text: 'l', isSung: false, fillRatio: 0, glowRatio: 0.25 },
    { index: 4, text: 'o', isSung: false, fillRatio: 0, glowRatio: 0 }
  ])
})

test('getLyricLineCharacters gives punctuation less timing weight', async () => {
  const { parseLyrics, getLyricLineCharacters } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]A,B\n[00:04.000]Next')

  assert.deepEqual(getLyricLineCharacters(lines, 0, 2), [
    { index: 0, text: 'A', isSung: true, fillRatio: 1, glowRatio: 1 },
    { index: 1, text: ',', isSung: false, fillRatio: 0.5, glowRatio: 1 },
    { index: 2, text: 'B', isSung: false, fillRatio: 0, glowRatio: 0.25 }
  ])
})

test('getLyricLineCharacters eases progress and warms the next character', async () => {
  const { parseLyrics, getLyricLineCharacters } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]ABCD\n[00:04.000]Next')

  assert.deepEqual(getLyricLineCharacters(lines, 0, 1), [
    { index: 0, text: 'A', isSung: false, fillRatio: 0.625, glowRatio: 1 },
    { index: 1, text: 'B', isSung: false, fillRatio: 0, glowRatio: 0.25 },
    { index: 2, text: 'C', isSung: false, fillRatio: 0, glowRatio: 0 },
    { index: 3, text: 'D', isSung: false, fillRatio: 0, glowRatio: 0 }
  ])
})

test('getLyricLineTokens prefers aligned token timing when available', async () => {
  const { parseLyrics, getLyricLineTokens } = await loadLyricsUtils()
  const lines = parseLyrics('[00:00.000]Hello world\n[00:10.000]Next')
  const alignment = {
    lines: [
      {
        index: 0,
        tokens: [
          { index: 0, text: 'Hello', kind: 'word', startMs: 0, endMs: 400, confidence: 1 },
          { index: 1, text: 'world', kind: 'word', startMs: 400, endMs: 800, confidence: 1 }
        ]
      }
    ]
  }

  assert.deepEqual(getLyricLineTokens(lines, 0, alignment, 0.5), [
    { index: 0, text: 'Hello', kind: 'word', isSung: true, fillRatio: 1, glowRatio: 1 },
    { index: 1, text: 'world', kind: 'word', isSung: false, fillRatio: 0.25, glowRatio: 1 }
  ])
})
