const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('lyrics navigation opens the lyric page after hydrating the selected track', async () => {
  const moduleUrl = pathToFileURL(
    path.join(process.cwd(), 'src/renderer/composables/useLyricsNavigation.js')
  ).href
  const { useLyricsNavigation } = await import(moduleUrl)

  let selectedTrack = null
  const router = { push: async (target) => target }
  const playerStore = {
    showLyricsForTrack: async (track) => {
      selectedTrack = track
      return track
    }
  }

  const { openLyricsForTrack } = useLyricsNavigation(playerStore, router)
  const target = { id: 'netease:1', title: 'Song', artist: 'Artist' }
  const route = await openLyricsForTrack(target)

  assert.equal(selectedTrack.id, 'netease:1')
  assert.equal(route, '/lyrics')
})
