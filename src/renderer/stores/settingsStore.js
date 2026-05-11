import { defineStore } from 'pinia'

const DEFAULT_SETTINGS = {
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
    closeToTray: raw.closeToTray === undefined ? DEFAULT_SETTINGS.closeToTray : Boolean(raw.closeToTray),
    rememberVolume: raw.rememberVolume === undefined ? DEFAULT_SETTINGS.rememberVolume : Boolean(raw.rememberVolume),
    startupRoute: normalizeRoute(raw.startupRoute, DEFAULT_SETTINGS.startupRoute),
    volume: Math.max(0, Math.min(1, Number.isFinite(raw.volume) ? raw.volume : DEFAULT_SETTINGS.volume)),
    lastRoute: typeof raw.lastRoute === 'string' && raw.lastRoute ? raw.lastRoute : DEFAULT_SETTINGS.lastRoute
  }
}

function needsRestart(previousSettings, nextSettings) {
  return (
    previousSettings.openAtLogin !== nextSettings.openAtLogin ||
    previousSettings.closeToTray !== nextSettings.closeToTray
  )
}

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    settings: normalizeSettings(),
    loaded: false,
    isSaving: false,
    needsRestart: false,
    statusMessage: '',
    error: ''
  }),
  getters: {
    startupRouteLabel(state) {
      const options = {
        last: '继续上次页面',
        '/': '首页',
        '/discover': '发现',
        '/library': '本地音乐',
        '/playback': '播放页',
        '/settings': '设置'
      }
      return options[state.settings.startupRoute] || '继续上次页面'
    }
  },
  actions: {
    async hydrate() {
      const nextSettings = await window.api.settings.get()
      this.settings = normalizeSettings(nextSettings || {})
      this.loaded = true
      this.error = ''
      return this.settings
    },
    async save(patch = {}) {
      const previousSettings = this.settings
      const nextSettings = normalizeSettings({ ...this.settings, ...patch })
      this.isSaving = true
      this.error = ''
      try {
        const savedSettings = await window.api.settings.save(nextSettings)
        this.settings = normalizeSettings(savedSettings || nextSettings)
        this.needsRestart = this.needsRestart || needsRestart(previousSettings, this.settings)
        this.statusMessage = '设置已保存'
        return this.settings
      } catch (error) {
        this.error = error instanceof Error ? error.message : '保存设置失败'
        throw error
      } finally {
        this.isSaving = false
      }
    },
    async reset() {
      this.isSaving = true
      this.error = ''
      try {
        const resetSettings = await window.api.settings.reset()
        this.settings = normalizeSettings(resetSettings || {})
        this.needsRestart = false
        this.statusMessage = '已恢复默认设置'
        return this.settings
      } catch (error) {
        this.error = error instanceof Error ? error.message : '恢复设置失败'
        throw error
      } finally {
        this.isSaving = false
      }
    },
    async persistRoute(route) {
      if (!route) return this.settings
      const savedSettings = await window.api.settings.save({ lastRoute: route })
      this.settings = normalizeSettings(savedSettings || { ...this.settings, lastRoute: route })
      return this.settings
    }
  }
})
