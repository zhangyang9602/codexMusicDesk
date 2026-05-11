const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('download actions appear in discover and playback views', async () => {
  const discoverUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/DiscoverView.js')).href
  const playbackUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/PlaybackView.js')).href
  const { default: DiscoverView } = await import(discoverUrl)
  const { default: PlaybackView } = await import(playbackUrl)

  assert.match(DiscoverView.template, /downloadTrack\(track, index\)/)
  assert.match(DiscoverView.template, /downloadLabel\(track\)/)
  assert.match(PlaybackView.template, /downloadCurrentTrack/)
  assert.match(PlaybackView.template, /downloadLabel/)
})
