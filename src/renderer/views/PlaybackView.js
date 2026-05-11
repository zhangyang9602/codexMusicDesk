import { computed, defineComponent } from 'vue'
import { useRouter } from 'vue-router'
import { useLyricsNavigation } from '../composables/useLyricsNavigation.js'
import { useFavoritesStore } from '../stores/favoritesStore.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'PlaybackView',
  setup() {
    const router = useRouter()
    const playerStore = usePlayerStore()
    const favoritesStore = useFavoritesStore()
    const { openCurrentLyrics } = useLyricsNavigation(playerStore, router)
    const queueLabel = computed(() => `播放队列 ${playerStore.queue.length} 首`)
    const progressLabel = computed(
      () => `${formatTime(playerStore.position)} / ${formatTime(playerStore.duration)}`
    )
    const heroCoverStyle = computed(() => {
      const coverUrl =
        resolveFileUrl(playerStore.currentTrack?.coverArtPath) || playerStore.currentTrack?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    })

    const playQueueIndex = async (index) => {
      await playerStore.playQueueIndex(index)
    }

    const removeQueueIndex = async (index) => {
      await playerStore.removeQueueIndex(index)
    }

    const moveQueueIndexToNext = async (index) => {
      await playerStore.moveQueueIndexToNext(index)
    }

    const clearQueue = async () => {
      await playerStore.clearQueue()
    }

    const downloadCurrentTrack = async () => {
      await playerStore.downloadCurrentTrack()
    }

    const toggleCurrentTrack = async () => {
      if (!playerStore.currentTrack) return
      await favoritesStore.toggle(playerStore.currentTrack)
    }

    const downloadLabel = computed(() => {
      if (playerStore.currentTrack?.downloadStatus === 'ready') return '已下载'
      if (playerStore.currentTrack?.downloadStatus === 'downloading') return '下载中'
      return '下载'
    })

    return {
      playerStore,
      favoritesStore,
      queueLabel,
      progressLabel,
      heroCoverStyle,
      playQueueIndex,
      removeQueueIndex,
      moveQueueIndexToNext,
      clearQueue,
      openCurrentLyrics,
      downloadCurrentTrack,
      toggleCurrentTrack,
      downloadLabel
    }
  },
  template: `
    <section class="stack gap-20">
      <div class="section-head">
        <div>
          <h1>播放页</h1>
          <p>当前歌曲、播放状态和队列都会同步到这里。</p>
        </div>
        <span class="pill">{{ playerStore.isPlaying ? '播放中' : '未播放' }}</span>
      </div>

      <p v-if="playerStore.playbackError" class="error-text">{{ playerStore.playbackError }}</p>

      <div class="hero-card">
        <button
          type="button"
          class="hero-cover cover-button"
          :style="heroCoverStyle"
          aria-label="查看歌词"
          @click="openCurrentLyrics"
        ></button>
        <div class="stack gap-8 hero-copy">
          <h2>{{ playerStore.currentTrack?.title || '未选择歌曲' }}</h2>
          <p class="muted">{{ playerStore.currentTrack?.artist || '从本地音乐页或发现页选择一首歌开始播放' }}</p>
          <p v-if="playerStore.currentTrack?.album" class="muted">{{ playerStore.currentTrack.album }}</p>
          <p class="muted">{{ queueLabel }}</p>
          <p class="muted">{{ progressLabel }}</p>
          <div class="controls">
            <button
              type="button"
              :disabled="!playerStore.currentTrack || !playerStore.currentTrack.sourceTrackId"
              @click="downloadCurrentTrack"
            >
              {{ downloadLabel }}
            </button>
            <button
              type="button"
              :disabled="!playerStore.currentTrack"
              @click="toggleCurrentTrack"
            >
              {{ favoritesStore.isFavorited(playerStore.currentTrack) ? '取消收藏' : '收藏' }}
            </button>
          </div>
        </div>
      </div>

      <div class="queue-panel">
        <div class="queue-panel__head">
          <div>
            <h3>播放列表</h3>
            <p class="muted">{{ queueLabel }}</p>
          </div>
          <button
            type="button"
            class="ghost-button"
            :disabled="playerStore.queue.length === 0"
            @click="clearQueue"
          >
            清空
          </button>
        </div>
        <div v-if="playerStore.queue.length === 0" class="empty-state">
          还没有载入播放队列。
        </div>
        <div v-else class="queue-list">
          <div
            v-for="(track, index) in playerStore.queue"
            :key="track.id"
            class="queue-row"
            :class="{ active: playerStore.currentIndex === index }"
          >
            <button
              type="button"
              class="queue-row__play"
              :aria-label="playerStore.currentIndex === index ? '当前播放' : '播放'"
              @click="playQueueIndex(index)"
            >
              {{ playerStore.currentIndex === index ? '▶' : index + 1 }}
            </button>
            <div class="queue-row__main">
              <strong>{{ track.title || '未命名歌曲' }}</strong>
              <span class="muted">{{ track.artist || '未知艺术家' }}</span>
            </div>
            <div class="queue-row__actions">
              <button
                type="button"
                class="ghost-button"
                :disabled="playerStore.currentIndex === index"
                @click.stop="moveQueueIndexToNext(index)"
              >
                下一首
              </button>
              <button
                type="button"
                class="ghost-button danger-ghost"
                @click.stop="removeQueueIndex(index)"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="queue-panel lyrics-teaser">
        <h3>歌词</h3>
        <p class="muted">当前歌词已移动到独立页面，便于跟随滚动和高亮。</p>
        <button type="button" @click="openCurrentLyrics">查看歌词</button>
      </div>
    </section>
  `
})
