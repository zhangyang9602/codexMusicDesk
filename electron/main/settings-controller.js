const fs = require('node:fs/promises')
const path = require('node:path')

const defaultSettings = {
  openAtLogin: false,
  closeToTray: true,
  rememberVolume: true,
  startupRoute: 'last',
  volume: 0.8,
  lastRoute: '/'
}

function normalizeRoute(value, fallback = 'last') {
  if (value === 'last') return 'last'
  if (typeof value !== 'string') return fallback
  if (value === '/' || value === '/discover' || value === '/library' || value === '/playback' || value === '/settings') {
    return value
  }
  return fallback
}

function normalizeSettings(raw = {}) {
  return {
    openAtLogin: Boolean(raw.openAtLogin),
    closeToTray: raw.closeToTray === undefined ? defaultSettings.closeToTray : Boolean(raw.closeToTray),
    rememberVolume: raw.rememberVolume === undefined ? defaultSettings.rememberVolume : Boolean(raw.rememberVolume),
    startupRoute: normalizeRoute(raw.startupRoute, defaultSettings.startupRoute),
    volume: Math.max(0, Math.min(1, Number.isFinite(raw.volume) ? raw.volume : defaultSettings.volume)),
    lastRoute: typeof raw.lastRoute === 'string' && raw.lastRoute ? raw.lastRoute : defaultSettings.lastRoute
  }
}

function createSettingsController({ app, userDataDir }) {
  const settingsFilePath = path.join(userDataDir, 'settings.json')
  let state = { ...defaultSettings }

  async function readFile() {
    try {
      const file = await fs.readFile(settingsFilePath, 'utf8')
      return JSON.parse(file)
    } catch (_error) {
      return null
    }
  }

  async function writeFile(nextState) {
    await fs.mkdir(path.dirname(settingsFilePath), { recursive: true })
    await fs.writeFile(settingsFilePath, JSON.stringify(nextState, null, 2), 'utf8')
  }

  function applySystemSettings(nextState) {
    if (typeof app?.setLoginItemSettings === 'function') {
      app.setLoginItemSettings({ openAtLogin: Boolean(nextState.openAtLogin) })
    }
  }

  return {
    async hydrate() {
      const storedSettings = normalizeSettings((await readFile()) || {})
      const systemOpenAtLogin =
        typeof app?.getLoginItemSettings === 'function'
          ? Boolean(app.getLoginItemSettings().openAtLogin)
          : storedSettings.openAtLogin
      state = {
        ...storedSettings,
        openAtLogin: systemOpenAtLogin
      }
      applySystemSettings(state)
      return this.getState()
    },
    getState() {
      return { ...state }
    },
    async update(patch = {}) {
      state = normalizeSettings({ ...state, ...patch })
      applySystemSettings(state)
      await writeFile(state)
      return this.getState()
    },
    async reset() {
      state = normalizeSettings(defaultSettings)
      applySystemSettings(state)
      await writeFile(state)
      return this.getState()
    },
    async setLastRoute(route) {
      if (!route) return this.getState()
      state = normalizeSettings({ ...state, lastRoute: route })
      await writeFile(state)
      return this.getState()
    }
  }
}

module.exports = { createSettingsController, defaultSettings, normalizeSettings, normalizeRoute }
