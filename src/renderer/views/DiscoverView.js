import { defineComponent, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useLyricsNavigation } from '../composables/useLyricsNavigation.js'
import { useFavoritesStore } from '../stores/favoritesStore.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'DiscoverView',
  setup() {
    const router = useRouter()
    const playerStore = usePlayerStore()
    const favoritesStore = useFavoritesStore()
    const { openLyricsForTrack } = useLyricsNavigation(playerStore, router)
    const keyword = ref('')
    const error = ref('')
    const isSearching = ref(false)
    const results = ref([])

    const searchSongs = async () => {
      const nextKeyword = keyword.value.trim()
      if (!nextKeyword) {
        results.value = []
        error.value = ''
        return
      }

      isSearching.value = true
      error.value = ''
      try {
        results.value = await window.api.online.searchSongs(nextKeyword)
      } catch (searchError) {
        error.value = searchError instanceof Error ? searchError.message : '搜索失败，请稍后重试'
      } finally {
        isSearching.value = false
      }
    }

    const playResult = async (track, index) => {
      const loaded = await playerStore.loadQueue(results.value, index)
      if (!loaded) return
      await playerStore.play(track)
    }

    const addToQueue = async (track) => {
      const nextQueue = [...playerStore.queue, track]
      const startIndex = playerStore.currentIndex >= 0 ? playerStore.currentIndex : 0
      await playerStore.loadQueue(nextQueue, startIndex)
    }

    const downloadTrack = async (track, index) => {
      const result = await playerStore.downloadTrack(track)
      if (!result) return

      results.value = results.value.map((item, itemIndex) =>
        itemIndex !== index
          ? item
          : {
              ...item,
              downloadStatus: result.status || 'failed',
              downloadError: result.errorMessage || '',
              downloadPath: result.downloadPath || item.downloadPath || ''
            }
      )

      favoritesStore.mergeTrackSnapshot({
        ...track,
        downloadStatus: result.status || 'failed',
        downloadError: result.errorMessage || '',
        downloadPath: result.downloadPath || track.downloadPath || ''
      })
    }

    const toggleFavorite = async (track) => {
      await favoritesStore.toggle(track)
    }

    const downloadLabel = (track) => {
      if (track?.downloadStatus === 'ready') return '已下载'
      if (track?.downloadStatus === 'downloading') return '下载中'
      return '下载'
    }

    const coverStyle = (track) => {
      const coverUrl = resolveFileUrl(track?.coverArtPath) || track?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    }

    return {
      keyword,
      error,
      isSearching,
      results,
      playerStore,
      favoritesStore,
      searchSongs,
      playResult,
      addToQueue,
      downloadTrack,
      toggleFavorite,
      downloadLabel,
      openLyricsForTrack,
      coverStyle,
      formatTime
    }
  },
  template: `
    <section class="stack gap-20">
      <div class="section-head">
        <div>
          <h1>发现</h1>
          <p>搜索在线歌曲，支持直接播放、加入队列、下载或收藏。</p>
        </div>
      </div>

      <form class="scan-form" @submit.prevent="searchSongs">
        <input
          v-model="keyword"
          class="path-input"
          placeholder="搜索在线歌曲"
        />
        <button type="submit" :disabled="isSearching">
          {{ isSearching ? '搜索中...' : '搜索' }}
        </button>
      </form>

      <p v-if="error" class="error-text">{{ error }}</p>
      <p v-if="playerStore.playbackError" class="error-text">{{ playerStore.playbackError }}</p>

      <div v-if="results.length === 0" class="empty-state">
        输入关键词后，这里会显示在线搜索结果。
      </div>

      <div v-else class="track-list">
        <div
          v-for="(track, index) in results"
          :key="track.id"
          class="track-row"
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
            </div>
          </div>
          <div class="track-meta">
            <span>{{ track.album }}</span>
            <span class="muted">{{ formatTime(track.duration) }}</span>
            <div class="controls">
              <button @click="playResult(track, index)">播放</button>
              <button @click="addToQueue(track)">加入队列</button>
              <button @click="toggleFavorite(track)">
                {{ favoritesStore.isFavorited(track) ? '取消收藏' : '收藏' }}
              </button>
              <button @click="downloadTrack(track, index)">{{ downloadLabel(track) }}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `
})
