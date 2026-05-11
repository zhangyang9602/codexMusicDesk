const test = require('node:test')
const assert = require('node:assert/strict')
const Module = require('node:module')
const path = require('node:path')

test('preload exposes online search and lyric helpers', () => {
  const exposed = {}
  const invocations = []
  const originalLoad = Module._load

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'electron') {
      return {
        contextBridge: {
          exposeInMainWorld: (name, value) => {
            exposed[name] = value
          }
        },
        ipcRenderer: {
          invoke: (...args) => {
            invocations.push(args)
            return Promise.resolve(null)
          },
          on: () => undefined,
          removeListener: () => undefined
        }
      }
    }
    return originalLoad(request, parent, isMain)
  }

  const preloadPath = path.join(process.cwd(), 'electron/preload/index.js')
  delete require.cache[preloadPath]
  require(preloadPath)
  Module._load = originalLoad

  assert.equal(typeof exposed.api.online.searchSongs, 'function')
  assert.equal(typeof exposed.api.online.resolveStreamUrl, 'function')
  assert.equal(typeof exposed.api.online.resolveStreamUrlFresh, 'function')
  assert.equal(typeof exposed.api.online.getLyrics, 'function')
  assert.equal(typeof exposed.api.online.retryLyrics, 'function')
  assert.equal(typeof exposed.api.download.start, 'function')
  assert.equal(typeof exposed.api.download.status, 'function')
  assert.equal(typeof exposed.api.download.cancel, 'function')
  assert.equal(typeof exposed.api.favorites.list, 'function')
  assert.equal(typeof exposed.api.favorites.save, 'function')
  assert.equal(typeof exposed.api.favorites.remove, 'function')
  assert.equal(typeof exposed.api.favorites.toggle, 'function')
  assert.equal(typeof exposed.api.player.playQueueIndex, 'function')
  assert.equal(typeof exposed.api.player.removeQueueIndex, 'function')
  assert.equal(typeof exposed.api.player.moveQueueIndexToNext, 'function')
  assert.equal(typeof exposed.api.player.clearQueue, 'function')
  assert.equal(typeof exposed.api.cache.getStats, 'function')
  assert.equal(typeof exposed.api.cache.clear, 'function')
  assert.equal(typeof exposed.api.cache.clearAll, 'function')
  assert.equal(typeof exposed.api.settings.get, 'function')
  assert.equal(typeof exposed.api.settings.save, 'function')
  assert.equal(typeof exposed.api.settings.reset, 'function')
  assert.equal(typeof exposed.api.app.restart, 'function')

  exposed.api.online.searchSongs('abc')
  assert.deepEqual(invocations[0], ['online:search-songs', 'abc'])
  exposed.api.online.resolveStreamUrlFresh({ sourceTrackId: '72394' })
  assert.deepEqual(invocations.at(-1), ['online:resolve-stream-url-fresh', { sourceTrackId: '72394' }])
  exposed.api.download.start({ sourceTrackId: '72394' })
  assert.deepEqual(invocations.at(-1), ['download:start', { sourceTrackId: '72394' }])
  exposed.api.favorites.toggle({ id: 'local:1', title: 'Song' })
  assert.deepEqual(invocations.at(-1), ['favorites:toggle', { id: 'local:1', title: 'Song' }])
  exposed.api.player.moveQueueIndexToNext(3)
  assert.deepEqual(invocations.at(-1), ['player:move-queue-index-to-next', 3])
  exposed.api.player.removeQueueIndex(2)
  assert.deepEqual(invocations.at(-1), ['player:remove-queue-index', 2])
  exposed.api.player.clearQueue()
  assert.deepEqual(invocations.at(-1), ['player:clear-queue'])
  exposed.api.cache.clear('downloads')
  assert.deepEqual(invocations.at(-1), ['cache:clear', 'downloads'])
  exposed.api.cache.clearAll()
  assert.deepEqual(invocations.at(-1), ['cache:clear-all'])
  exposed.api.settings.save({ closeToTray: true })
  assert.deepEqual(invocations.at(-1), ['settings:save', { closeToTray: true }])
  exposed.api.app.restart()
  assert.deepEqual(invocations.at(-1), ['app:restart'])
})
