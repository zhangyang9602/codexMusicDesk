const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('PlaybackView template shows a lyrics teaser instead of the full lyric block', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/PlaybackView.js')).href
  const { default: PlaybackView } = await import(moduleUrl)

  assert.match(PlaybackView.template, /查看歌词/)
  assert.doesNotMatch(PlaybackView.template, /lyrics-block/)
})
