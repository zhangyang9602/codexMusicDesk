import { computed, defineComponent, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useLyricsNavigation } from '../composables/useLyricsNavigation.js'
import { useFavoritesStore } from '../stores/favoritesStore.js'
import { useLibraryStore } from '../stores/libraryStore.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'LibraryView',
  setup() {
    const router = useRouter()
    const libraryStore = useLibraryStore()
    const playerStore = usePlayerStore()
    const favoritesStore = useFavoritesStore()
    const { openLyricsForTrack } = useLyricsNavigation(playerStore, router)
    const pendingPath = ref(libraryStore.rootPath || 'C:\\Users\\zys\\Music')

    const trackCountLabel = computed(() => `共 ${libraryStore.tracks.length} 首歌曲`)
    const scanStatusLabel = computed(() => {
      const progress = libraryStore.scanProgress
      if (!progress) return ''
      return `发现 ${progress.discovered}，解析 ${progress.parsed}，复用 ${progress.reused}，失败 ${progress.failed}`
    })
    const scanSummaryLabel = computed(() => {
      const summary = libraryStore.scanSummary
      if (!summary) return ''
      return `已完成：发现 ${summary.discovered}，解析 ${summary.parsed}，复用 ${summary.reused}，移除 ${summary.removed}，失败 ${summary.failed}`
    })
    const latestScanError = computed(() => {
      if (!libraryStore.scanErrors.length) return ''
      const lastError = libraryStore.scanErrors[libraryStore.scanErrors.length - 1]
      return `${lastError.message} (${lastError.filePath})`
    })

    const scanLibrary = async () => {
      await libraryStore.scan(pendingPath.value.trim())
    }

    const playTrack = async (track, index) => {
      await playerStore.loadQueue(libraryStore.tracks, index)
      await playerStore.play(track)
    }

    const toggleFavorite = async (track) => {
      await favoritesStore.toggle(track)
    }

    const coverStyle = (track) => {
      const coverUrl = resolveFileUrl(track?.coverArtPath)
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    }

    return {
      libraryStore,
      playerStore,
      favoritesStore,
      pendingPath,
      trackCountLabel,
      scanStatusLabel,
      scanSummaryLabel,
      latestScanError,
      scanLibrary,
      playTrack,
      toggleFavorite,
      openLyricsForTrack,
      coverStyle,
      formatTime
    }
  },
  template: `
    <section class="stack gap-20">
      <div class="section-head">
        <div>
          <h1>本地音乐</h1>
          <p>扫描本地目录，生成播放列表并直接开始播放。</p>
        </div>
      </div>

      <form class="scan-form" @submit.prevent="scanLibrary">
        <input
          v-model="pendingPath"
          class="path-input"
          placeholder="输入本地音乐目录，例如 C:\\Users\\zys\\Music"
        />
        <button type="submit" :disabled="libraryStore.isLoading">
          {{ libraryStore.isLoading ? '扫描中...' : '扫描音乐库' }}
        </button>
      </form>

      <p v-if="libraryStore.error" class="error-text">{{ libraryStore.error }}</p>
      <p v-if="latestScanError" class="error-text">{{ latestScanError }}</p>
      <p v-if="scanStatusLabel" class="muted">{{ scanStatusLabel }}</p>
      <p v-else-if="scanSummaryLabel" class="muted">{{ scanSummaryLabel }}</p>

      <div class="section-head library-summary">
        <strong>{{ trackCountLabel }}</strong>
        <span v-if="libraryStore.rootPath" class="muted">{{ libraryStore.rootPath }}</span>
      </div>

      <div v-if="!libraryStore.hasTracks" class="empty-state">
        扫描结果会显示在这里，支持 mp3、flac、wav、m4a、ogg、aac。
      </div>

      <div v-else class="track-list">
        <button
          v-for="(track, index) in libraryStore.tracks"
          :key="track.id"
          class="track-row"
          @click="playTrack(track, index)"
        >
          <div class="track-card-main">
            <button
              type="button"
              class="track-cover cover-button"
              :style="coverStyle(track)"
              aria-label="查看歌词"
              @click.stop="openLyricsForTrack(track)"
            ></button>
            <div class="track-main">
              <strong>{{ track.title }}</strong>
              <span class="muted">{{ track.artist }}</span>
              <span v-if="track.albumArtist && track.albumArtist !== track.artist" class="muted">
                {{ track.albumArtist }}
              </span>
            </div>
          </div>
          <div class="track-meta">
            <span>{{ track.album }}</span>
            <span class="muted">{{ formatTime(track.duration) }}</span>
            <button
              type="button"
              class="ghost-button"
              @click.stop="toggleFavorite(track)"
            >
              {{ favoritesStore.isFavorited(track) ? '取消收藏' : '收藏' }}
            </button>
            <span class="pill" v-if="playerStore.currentTrack && playerStore.currentTrack.id === track.id">
              {{ playerStore.isPlaying ? '播放中' : '已暂停' }}
            </span>
          </div>
        </button>
      </div>
    </section>
  `
})
