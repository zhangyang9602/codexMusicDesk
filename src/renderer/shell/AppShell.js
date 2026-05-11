import { computed, defineComponent } from 'vue'
import { RouterLink, RouterView, useRouter } from 'vue-router'
import { useLyricsNavigation } from '../composables/useLyricsNavigation.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'AppShell',
  components: {
    RouterLink,
    RouterView
  },
  setup() {
    const router = useRouter()
    const playerStore = usePlayerStore()
    const { openCurrentLyrics } = useLyricsNavigation(playerStore, router)
    const drawerTrack = computed(() => playerStore.currentTrack)
    const currentTitle = computed(() => playerStore.currentTrack?.title || '未播放')
    const currentArtist = computed(() => playerStore.currentTrack?.artist || '等待选择歌曲')
    const currentAlbum = computed(() => drawerTrack.value?.album || '未识别专辑')
    const currentComposer = computed(() => drawerTrack.value?.composer || '未识别作曲')
    const currentGenres = computed(() =>
      Array.isArray(drawerTrack.value?.genre) && drawerTrack.value.genre.length
        ? drawerTrack.value.genre.join(' / ')
        : '未识别流派'
    )
    const currentComment = computed(() => drawerTrack.value?.comment || '暂无评论摘要')
    const positionLabel = computed(() => formatTime(playerStore.position))
    const durationLabel = computed(() => formatTime(playerStore.duration))
    const currentCoverStyle = computed(() => {
      const coverUrl =
        resolveFileUrl(playerStore.currentTrack?.coverArtPath) || playerStore.currentTrack?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    })

    const togglePlay = async () => playerStore.toggle()
    const next = async () => playerStore.next()
    const prev = async () => playerStore.prev()
    const changeProgress = async (event) => playerStore.seek(Number(event.target.value))
    const changeVolume = async (event) => playerStore.setVolume(Number(event.target.value))
    const toggleWindow = () => window.api.window.toggle()

    return {
      playerStore,
      currentTitle,
      currentArtist,
      currentAlbum,
      currentComposer,
      currentGenres,
      currentComment,
      positionLabel,
      durationLabel,
      currentCoverStyle,
      togglePlay,
      next,
      prev,
      changeProgress,
      changeVolume,
      openCurrentLyrics,
      toggleWindow
    }
  },
  template: `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <span class="brand-mark"></span>
          <span>Codex Music Desk</span>
        </div>
        <nav class="nav" aria-label="主导航">
          <RouterLink to="/">首页</RouterLink>
          <RouterLink to="/discover">发现</RouterLink>
          <RouterLink to="/favorites">收藏</RouterLink>
          <RouterLink to="/library">本地音乐</RouterLink>
          <RouterLink to="/playback">播放页</RouterLink>
          <RouterLink to="/settings">设置</RouterLink>
        </nav>
      </aside>
      <main class="content">
        <header class="topbar">
          <input class="search" placeholder="搜索功能将在发现页中使用" />
          <div class="topbar-actions">
            <button class="ghost-button" @click="toggleWindow">显示/隐藏窗口</button>
          </div>
        </header>
        <section class="page">
          <RouterView />
        </section>
        <footer class="playerbar playerbar-grid">
          <div class="now-playing">
            <button
              type="button"
              class="cover cover-button"
              :style="currentCoverStyle"
              aria-label="查看当前歌曲歌词"
              @click="openCurrentLyrics"
            ></button>
            <div class="now-playing-text">
              <div class="title">{{ currentTitle }}</div>
              <div class="subtitle">{{ currentArtist }}</div>
            </div>
          </div>
          <div class="transport">
            <div class="controls transport-controls">
              <button class="icon-button" @click="prev" aria-label="上一首">上一首</button>
              <button class="primary-control" @click="togglePlay">
                {{ playerStore.isPlaying ? '暂停' : '播放' }}
              </button>
              <button class="icon-button" @click="next" aria-label="下一首">下一首</button>
            </div>
            <div class="progress-row">
              <span>{{ positionLabel }}</span>
              <input
                class="range-input"
                type="range"
                min="0"
                :max="playerStore.duration || 0"
                :value="playerStore.position"
                @input="changeProgress"
              />
              <span>{{ durationLabel }}</span>
            </div>
          </div>
          <div class="volume-box">
            <span>音量</span>
            <input
              class="range-input"
              type="range"
              min="0"
              max="1"
              step="0.01"
              :value="playerStore.volume"
              @input="changeVolume"
            />
          </div>
        </footer>
      </main>
      <aside class="drawer">
        <div class="drawer-title">当前曲目信息</div>
        <div class="drawer-block">
          <strong>专辑</strong>
          <p>{{ currentAlbum }}</p>
        </div>
        <div class="drawer-block">
          <strong>作曲</strong>
          <p>{{ currentComposer }}</p>
        </div>
        <div class="drawer-block">
          <strong>流派</strong>
          <p>{{ currentGenres }}</p>
        </div>
        <div class="drawer-block">
          <strong>评论</strong>
          <p>{{ currentComment }}</p>
        </div>
      </aside>
    </div>
  `
})
