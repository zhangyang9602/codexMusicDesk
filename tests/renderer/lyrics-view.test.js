const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('LyricsView template compiles', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  assert.match(LyricsView.template, /lyrics-page/)
  assert.match(LyricsView.template, /返回/)
  assert.match(LyricsView.template, /当前歌词/)
})

test('LyricsView template exposes lyric list and active-line hooks', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  assert.match(LyricsView.template, /lyrics-page__list/)
  assert.match(LyricsView.template, /lyrics-page__line--active/)
  assert.match(LyricsView.template, /lyrics-page__back/)
})

test('LyricsView template renders per-character lyric follow hooks', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  assert.match(LyricsView.template, /getLineCharacters\(line\)/)
  assert.match(LyricsView.template, /lyrics-page__char/)
  assert.match(LyricsView.template, /lyrics-page__char--sung/)
  assert.match(LyricsView.template, /getCharacterStyle\(line, character\)/)
  assert.match(LyricsView.setup.toString(), /--char-glow/)
})

test('LyricsView template exposes polished lyric page regions', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  assert.match(LyricsView.template, /lyrics-page__status/)
  assert.match(LyricsView.template, /lyrics-page__meta/)
  assert.match(LyricsView.template, /lyrics-page__stage/)
})

test('LyricsView scroll follow runs immediately when opening mid-song', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/LyricsView.js')).href
  const { default: LyricsView } = await import(moduleUrl)

  const setupSource = LyricsView.setup.toString()
  assert.match(setupSource, /scrollActiveLine/)
  assert.match(setupSource, /immediate:\s*true/)
})
