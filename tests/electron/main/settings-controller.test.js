const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

const { createSettingsController, defaultSettings } = require('../../../electron/main/settings-controller')

test('settings controller loads defaults and persists updates', async () => {
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-music-settings-'))
  const loginSettings = []
  const loginItemState = { openAtLogin: false }
  const controller = createSettingsController({
    app: {
      setLoginItemSettings: (value) => loginSettings.push(value),
      getLoginItemSettings: () => ({ openAtLogin: loginItemState.openAtLogin }),
      relaunch: () => undefined,
      quit: () => undefined
    },
    userDataDir
  })

  await controller.hydrate()

  assert.deepEqual(controller.getState(), defaultSettings)

  const next = await controller.update({
    openAtLogin: true,
    closeToTray: false,
    startupRoute: '/library'
  })

  assert.equal(next.openAtLogin, true)
  assert.equal(next.closeToTray, false)
  assert.equal(loginSettings.at(-1).openAtLogin, true)
  loginItemState.openAtLogin = true

  const reread = createSettingsController({
    app: {
      setLoginItemSettings: () => undefined,
      getLoginItemSettings: () => ({ openAtLogin: loginItemState.openAtLogin }),
      relaunch: () => undefined,
      quit: () => undefined
    },
    userDataDir
  })

  await reread.hydrate()
  assert.equal(reread.getState().startupRoute, '/library')
  assert.equal(reread.getState().openAtLogin, true)

  const resetState = await reread.reset()
  assert.equal(resetState.openAtLogin, false)
  assert.equal(resetState.closeToTray, true)
})
