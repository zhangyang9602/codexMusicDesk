const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

const { createPlayerController } = require('../../../electron/main/player')

test('player controller loads a queue and selects the first track', () => {
  const player = createPlayerController()
  const queue = [
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ]

  const state = player.loadQueue(queue)

  assert.equal(state.queue.length, 2)
  assert.equal(state.currentTrack.id, 'track-1')
  assert.equal(state.currentIndex, 0)
  assert.equal(state.isPlaying, false)
})

test('player controller advances through the queue and stops at the end', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ])

  player.next()
  let state = player.getState()
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.currentIndex, 1)

  player.next()
  state = player.getState()
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.currentIndex, 1)
  assert.equal(state.isPlaying, false)
})

test('player controller notifies subscribers when state changes', () => {
  const player = createPlayerController()
  const snapshots = []

  const unsubscribe = player.subscribe((state) => {
    snapshots.push({
      currentTrack: state.currentTrack ? state.currentTrack.id : null,
      isPlaying: state.isPlaying,
      currentIndex: state.currentIndex
    })
  })

  player.loadQueue([{ id: 'track-1', title: 'First Song' }])
  player.play()
  player.pause()
  unsubscribe()

  assert.deepEqual(snapshots, [
    { currentTrack: 'track-1', isPlaying: false, currentIndex: 0 },
    { currentTrack: 'track-1', isPlaying: true, currentIndex: 0 },
    { currentTrack: 'track-1', isPlaying: false, currentIndex: 0 }
  ])
})

test('player controller clamps volume and syncs playback progress', () => {
  const player = createPlayerController()
  player.loadQueue([{ id: 'track-1', title: 'First Song' }])

  let state = player.setVolume(4)
  assert.equal(state.volume, 1)

  state = player.syncProgress({ position: 37.5, duration: 180 })
  assert.equal(state.position, 37.5)
  assert.equal(state.duration, 180)

  state = player.seek(-12)
  assert.equal(state.position, 0)
})

test('player controller advances to the next track when the current one ends', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ])
  player.play()

  const state = player.completeTrack()

  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.currentIndex, 1)
  assert.equal(state.isPlaying, true)
  assert.equal(state.position, 0)
})

test('player controller plays a queue index without replacing the queue', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' },
    { id: 'track-3', title: 'Third Song' }
  ])

  const state = player.playQueueIndex(2)

  assert.equal(state.currentTrack.id, 'track-3')
  assert.equal(state.currentIndex, 2)
  assert.equal(state.isPlaying, true)
  assert.deepEqual(
    state.queue.map((track) => track.id),
    ['track-1', 'track-2', 'track-3']
  )
})

test('player controller removes queued tracks and keeps the current song aligned', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' },
    { id: 'track-3', title: 'Third Song' }
  ])
  player.playQueueIndex(1)

  let state = player.removeQueueIndex(0)
  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.currentIndex, 0)
  assert.deepEqual(
    state.queue.map((track) => track.id),
    ['track-2', 'track-3']
  )

  state = player.removeQueueIndex(0)
  assert.equal(state.currentTrack.id, 'track-3')
  assert.equal(state.currentIndex, 0)
  assert.deepEqual(
    state.queue.map((track) => track.id),
    ['track-3']
  )
})

test('player controller moves a queued track to play next', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' },
    { id: 'track-3', title: 'Third Song' },
    { id: 'track-4', title: 'Fourth Song' }
  ])
  player.playQueueIndex(1)

  const state = player.moveQueueIndexToNext(3)

  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.currentIndex, 1)
  assert.deepEqual(
    state.queue.map((track) => track.id),
    ['track-1', 'track-2', 'track-4', 'track-3']
  )
})

test('player controller clears the queue and resets playback state', () => {
  const player = createPlayerController()
  player.loadQueue([{ id: 'track-1', title: 'First Song' }])
  player.play()
  player.syncProgress({ position: 42, duration: 180 })

  const state = player.clearQueue()

  assert.equal(state.currentTrack, null)
  assert.equal(state.currentIndex, -1)
  assert.equal(state.isPlaying, false)
  assert.equal(state.position, 0)
  assert.equal(state.duration, 0)
  assert.deepEqual(state.queue, [])
})

test('player controller ignores stale progress sync for a previous track', () => {
  const player = createPlayerController()
  player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ])
  player.play()

  const nextState = player.completeTrack()
  assert.equal(nextState.currentTrack.id, 'track-2')
  assert.equal(nextState.position, 0)

  const state = player.syncProgress({
    trackId: 'track-1',
    position: 179,
    duration: 180
  })

  assert.equal(state.currentTrack.id, 'track-2')
  assert.equal(state.currentIndex, 1)
  assert.equal(state.position, 0)
  assert.equal(state.duration, 0)
})

test('player controller increments playback revision only when the current track changes', () => {
  const player = createPlayerController()
  const loadedState = player.loadQueue([
    { id: 'track-1', title: 'First Song' },
    { id: 'track-2', title: 'Second Song' }
  ])
  const loadedRevision = loadedState.playbackRevision

  const progressState = player.syncProgress({
    trackId: 'track-1',
    position: 25,
    duration: 180
  })
  assert.equal(progressState.playbackRevision, loadedRevision)

  const nextState = player.completeTrack()
  assert.equal(nextState.currentTrack.id, 'track-2')
  assert.equal(nextState.playbackRevision, loadedRevision + 1)
})

test('player controller increments seek revision only for explicit seeks', () => {
  const player = createPlayerController()
  const loadedState = player.loadQueue([{ id: 'track-1', title: 'First Song' }])
  const loadedSeekRevision = loadedState.seekRevision

  const progressState = player.syncProgress({
    trackId: 'track-1',
    position: 25,
    duration: 180
  })
  assert.equal(progressState.seekRevision, loadedSeekRevision)

  const seekState = player.seek(72)
  assert.equal(seekState.position, 72)
  assert.equal(seekState.seekRevision, loadedSeekRevision + 1)
})

test('player controller restores a persisted queue snapshot on startup', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-player-'))
  const snapshotPath = path.join(tempDir, 'player-state.json')
  const persistedSnapshot = {
    isPlaying: true,
    currentTrack: { id: 'track-2', title: 'Second Song', sourceType: 'local' },
    currentIndex: 1,
    queue: [
      { id: 'track-1', title: 'First Song', sourceType: 'local' },
      { id: 'track-2', title: 'Second Song', sourceType: 'local' }
    ],
    volume: 0.42,
    position: 37,
    duration: 180,
    playbackRevision: 3,
    seekRevision: 4
  }

  try {
    await fs.writeFile(snapshotPath, JSON.stringify(persistedSnapshot), 'utf8')

    const player = createPlayerController({
      stateFilePath: snapshotPath
    })

    await player.hydrate()

    const state = player.getState()
    assert.equal(state.isPlaying, false)
    assert.equal(state.currentTrack?.id, 'track-2')
    assert.equal(state.currentIndex, 1)
    assert.deepEqual(
      state.queue.map((track) => track.id),
      ['track-1', 'track-2']
    )
    assert.equal(state.volume, 0.42)
    assert.equal(state.position, 37)
    assert.equal(state.duration, 180)
    assert.equal(state.playbackRevision, 3)
    assert.equal(state.seekRevision, 4)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

test('player controller restores queue snapshot without auto-playing on startup', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-player-'))
  const snapshotPath = path.join(tempDir, 'player-state.json')
  const persistedSnapshot = {
    isPlaying: true,
    currentTrack: { id: 'track-2', title: 'Second Song', sourceType: 'local' },
    currentIndex: 1,
    queue: [
      { id: 'track-1', title: 'First Song', sourceType: 'local' },
      { id: 'track-2', title: 'Second Song', sourceType: 'local' }
    ],
    volume: 0.42,
    position: 37,
    duration: 180,
    playbackRevision: 3,
    seekRevision: 4
  }

  try {
    await fs.writeFile(snapshotPath, JSON.stringify(persistedSnapshot), 'utf8')

    const player = createPlayerController({
      stateFilePath: snapshotPath
    })

    await player.hydrate()

    const state = player.getState()
    assert.equal(state.currentTrack?.id, 'track-2')
    assert.equal(state.currentIndex, 1)
    assert.deepEqual(
      state.queue.map((track) => track.id),
      ['track-1', 'track-2']
    )
    assert.equal(state.isPlaying, false)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})
