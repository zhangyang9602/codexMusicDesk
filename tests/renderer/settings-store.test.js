const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function loadSettingsStoreModule() {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/stores/settingsStore.js')).href
  return import(moduleUrl)
}

test('settings store hydrates saved settings and records restart-required changes', async () => {
  const savedPayloads = []
  global.window = {
    api: {
      settings: {
        get: async () => ({
          openAtLogin: false,
          closeToTray: true,
          rememberVolume: true,
          startupRoute: 'last',
          volume: 0.42,
          lastRoute: '/library'
        }),
        save: async (payload) => {
          savedPayloads.push(payload)
          return payload
        },
        reset: async () => ({
          openAtLogin: false,
          closeToTray: true,
          rememberVolume: true,
          startupRoute: 'last',
          volume: 0.8,
          lastRoute: '/'
        })
      }
    }
  }

  const { createPinia, setActivePinia } = await import('pinia')
  setActivePinia(createPinia())
  const { useSettingsStore } = await loadSettingsStoreModule()
  const store = useSettingsStore()

  await store.hydrate()
  assert.equal(store.settings.volume, 0.42)
  assert.equal(store.settings.lastRoute, '/library')

  await store.save({ openAtLogin: true })
  assert.equal(store.needsRestart, true)
  assert.equal(savedPayloads.at(-1).openAtLogin, true)

  await store.persistRoute('/playback')
  assert.equal(savedPayloads.at(-1).lastRoute, '/playback')

  delete global.window
})
