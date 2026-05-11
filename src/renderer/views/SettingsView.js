import { computed, defineComponent, onMounted, reactive, ref } from 'vue'
import { useSettingsStore } from '../stores/settingsStore.js'

const cacheGroupOrder = ['library', 'artwork', 'lyrics', 'streams', 'downloads']
const startupRouteOptions = [
  { value: 'last', label: '继续上次页面' },
  { value: '/', label: '首页' },
  { value: '/discover', label: '发现' },
  { value: '/library', label: '本地音乐' },
  { value: '/playback', label: '播放页' },
  { value: '/settings', label: '设置' }
]

function createDraft(settings) {
  return {
    openAtLogin: settings.openAtLogin,
    closeToTray: settings.closeToTray,
    rememberVolume: settings.rememberVolume,
    startupRoute: settings.startupRoute,
    volume: settings.volume,
    lastRoute: settings.lastRoute
  }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB']
  let size = value / 1024
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }
  return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[unitIndex]}`
}

export default defineComponent({
  name: 'SettingsView',
  setup() {
    const settingsStore = useSettingsStore()
    const draft = reactive(createDraft(settingsStore.settings))
    const cacheStats = ref(null)
    const cacheError = ref('')
    const cacheBusyKey = ref('')
    const loading = ref(true)
    const saving = ref(false)
    const restartPromptVisible = computed(() => settingsStore.needsRestart)
    const cacheGroups = computed(() => {
      const groups = cacheStats.value?.groups || {}
      return cacheGroupOrder.map((key) => ({
        key,
        label: groups[key]?.label || key,
        description: groups[key]?.description || '',
        fileCount: groups[key]?.fileCount || 0,
        bytes: groups[key]?.bytes || 0,
        sizeLabel: formatBytes(groups[key]?.bytes || 0),
        isDownloadGroup: key === 'downloads'
      }))
    })
    const cacheTotalLabel = computed(() => formatBytes(cacheStats.value?.total?.bytes || 0))
    const cacheTotalFiles = computed(() => cacheStats.value?.total?.fileCount || 0)

    const syncDraft = () => {
      Object.assign(draft, createDraft(settingsStore.settings))
    }

    const loadCacheStats = async () => {
      cacheError.value = ''
      try {
        cacheStats.value = await window.api.cache.getStats()
      } catch (error) {
        cacheError.value = error instanceof Error ? error.message : '读取缓存统计失败'
      }
    }

    const load = async () => {
      loading.value = true
      try {
        await settingsStore.hydrate()
        syncDraft()
        await loadCacheStats()
      } finally {
        loading.value = false
      }
    }

    const save = async () => {
      saving.value = true
      try {
        await settingsStore.save({ ...draft, volume: Number(draft.volume) })
        syncDraft()
      } finally {
        saving.value = false
      }
    }

    const reset = async () => {
      saving.value = true
      try {
        await settingsStore.reset()
        syncDraft()
      } finally {
        saving.value = false
      }
    }

    const restart = () => window.api.app.restart()
    const refreshCacheStats = () => loadCacheStats()
    const clearCacheGroup = async (groupKey) => {
      cacheBusyKey.value = groupKey
      cacheError.value = ''
      try {
        cacheStats.value = await window.api.cache.clear(groupKey)
      } catch (error) {
        cacheError.value = error instanceof Error ? error.message : '清理缓存失败'
      } finally {
        cacheBusyKey.value = ''
      }
    }
    const clearAllCaches = async () => {
      cacheBusyKey.value = 'all'
      cacheError.value = ''
      try {
        cacheStats.value = await window.api.cache.clearAll()
      } catch (error) {
        cacheError.value = error instanceof Error ? error.message : '清理全部缓存失败'
      } finally {
        cacheBusyKey.value = ''
      }
    }

    onMounted(load)

    return {
      cacheBusyKey,
      cacheError,
      cacheGroups,
      cacheTotalFiles,
      cacheTotalLabel,
      draft,
      loading,
      saving,
      restartPromptVisible,
      settingsStore,
      startupRouteOptions,
      save,
      reset,
      restart,
      refreshCacheStats,
      clearCacheGroup,
      clearAllCaches
    }
  },
  template: `
    <section class="settings-page stack gap-20">
      <div class="section-head">
        <div>
          <h1>设置</h1>
          <p>快捷键、托盘、启动行为和缓存设置都会在这里统一管理。</p>
        </div>
        <div class="settings-status">
          <span v-if="settingsStore.statusMessage" class="settings-chip">{{ settingsStore.statusMessage }}</span>
          <span v-if="restartPromptVisible" class="settings-chip settings-chip--warn">需要重启</span>
        </div>
      </div>

      <div v-if="loading" class="empty-state">正在读取设置...</div>

      <template v-else>
        <div v-if="settingsStore.error" class="empty-state error-text">{{ settingsStore.error }}</div>

        <div v-if="restartPromptVisible" class="settings-banner">
          <div>
            <strong>有些改动建议重启后再确认一次。</strong>
            <p>开机自启和托盘行为已经保存，点击重启可以让系统设置完整刷新。</p>
          </div>
          <button type="button" class="ghost-button" @click="restart">立即重启</button>
        </div>

        <div class="settings-grid">
          <article class="settings-panel">
            <h3>启动与窗口</h3>
            <label class="setting-row">
              <input v-model="draft.openAtLogin" type="checkbox" />
              <span>
                <strong>开机自启</strong>
                <span>让应用在系统启动时自动打开。</span>
              </span>
            </label>
            <label class="setting-row">
              <input v-model="draft.closeToTray" type="checkbox" />
              <span>
                <strong>关闭窗口时转入托盘</strong>
                <span>点击窗口关闭按钮后只隐藏窗口，不直接退出。</span>
              </span>
            </label>
            <label class="setting-row">
              <span>
                <strong>启动时进入页面</strong>
                <span>决定应用打开后最先显示的页面。</span>
              </span>
              <select v-model="draft.startupRoute" class="setting-select">
                <option v-for="option in startupRouteOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </label>
          </article>

          <article class="settings-panel">
            <h3>播放与记忆</h3>
            <label class="setting-row">
              <input v-model="draft.rememberVolume" type="checkbox" />
              <span>
                <strong>记住音量</strong>
                <span>重新打开应用时恢复上一次音量。</span>
              </span>
            </label>
            <label class="setting-row">
              <span>
                <strong>默认音量</strong>
                <span>关闭音量记忆时，启动会使用这里的数值。</span>
              </span>
              <input v-model="draft.volume" class="setting-range" type="range" min="0" max="1" step="0.01" />
            </label>
            <div class="setting-preview">
              <span>当前保存的音量</span>
              <strong>{{ Number(draft.volume).toFixed(2) }}</strong>
            </div>
          </article>

          <article class="settings-panel settings-panel--wide">
            <h3>当前状态</h3>
            <div class="settings-summary">
              <div>
                <span>启动页</span>
                <strong>{{ settingsStore.startupRouteLabel }}</strong>
              </div>
              <div>
                <span>上次页面</span>
                <strong>{{ settingsStore.settings.lastRoute }}</strong>
              </div>
              <div>
                <span>托盘行为</span>
                <strong>{{ draft.closeToTray ? '关闭后隐藏' : '关闭后退出' }}</strong>
              </div>
              <div>
                <span>音量记忆</span>
                <strong>{{ draft.rememberVolume ? '开启' : '关闭' }}</strong>
              </div>
            </div>
          </article>

          <article class="settings-panel settings-panel--wide cache-panel">
            <div class="settings-panel-head">
              <div>
                <h3>存储与缓存</h3>
                <p>下载文件会占用真实磁盘空间，清理前请确认不再需要离线播放。</p>
              </div>
              <div class="cache-total">
                <span>{{ cacheTotalFiles }} 个文件</span>
                <strong>{{ cacheTotalLabel }}</strong>
              </div>
            </div>
            <div v-if="cacheError" class="empty-state error-text">{{ cacheError }}</div>
            <div class="cache-list">
              <div v-for="group in cacheGroups" :key="group.key" class="cache-row">
                <div>
                  <strong>{{ group.label }}</strong>
                  <span>{{ group.description }}</span>
                  <span v-if="group.isDownloadGroup" class="cache-warning">包含已下载歌曲文件</span>
                </div>
                <div class="cache-metrics">
                  <span>{{ group.fileCount }} 个文件</span>
                  <strong>{{ group.sizeLabel }}</strong>
                </div>
                <button
                  type="button"
                  class="ghost-button"
                  :disabled="cacheBusyKey === group.key || group.fileCount === 0"
                  @click="clearCacheGroup(group.key)"
                >
                  {{ cacheBusyKey === group.key ? '清理中...' : '清理' }}
                </button>
              </div>
            </div>
            <div class="settings-actions">
              <button type="button" class="ghost-button" :disabled="Boolean(cacheBusyKey)" @click="refreshCacheStats">
                刷新缓存统计
              </button>
              <button
                type="button"
                class="danger-button"
                :disabled="Boolean(cacheBusyKey) || cacheTotalFiles === 0"
                @click="clearAllCaches"
              >
                {{ cacheBusyKey === 'all' ? '清理中...' : '清理全部缓存和下载文件' }}
              </button>
            </div>
          </article>
        </div>

        <div class="settings-actions">
          <button type="button" class="ghost-button" :disabled="saving" @click="reset">恢复默认</button>
          <button type="button" class="primary-control" :disabled="saving" @click="save">
            {{ saving ? '保存中...' : '保存设置' }}
          </button>
        </div>
      </template>
    </section>
  `
})
