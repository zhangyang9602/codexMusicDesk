const test = require('node:test')
const assert = require('node:assert/strict')
const { createPlayerController } = require('../../../electron/main/player')

test('completeTrack advances when another queue item exists', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ])
  player.play()

  const state = player.completeTrack()

  assert.equal(state.currentIndex, 1)
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.isPlaying, true)
})

test('completeTrack stops at the last queue item instead of looping', () => {
  const player = createPlayerController()
  player.loadQueue(
    [
      { id: 'track-1', title: 'First Song' },
      { id: 'track-2', title: 'Second Song' }
    ],
    1
  )
  player.play()

  const state = player.completeTrack()

  assert.equal(state.currentIndex, 1)
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.isPlaying, false)
  assert.equal(state.position, 0)
})

test('next stops at the end of the queue instead of wrapping', () => {
  const player = createPlayerController()
  player.loadQueue([{ id: 'track-1', title: 'First Song' }])
  player.play()

  const state = player.next()

  assert.equal(state.currentIndex, 0)
  assert.equal(state.currentTrack.id, 'track-1')
  assert.equal(state.isPlaying, false)
})
