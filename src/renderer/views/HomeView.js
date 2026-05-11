import { defineComponent } from 'vue'
import { useRouter } from 'vue-router'
import { useLyricsNavigation } from '../composables/useLyricsNavigation.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'HomeView',
  setup() {
    const router = useRouter()
    const playerStore = usePlayerStore()
    const { openLyricsForTrack } = useLyricsNavigation(playerStore, router)

    const playRecentTrack = async (trackId) => {
      await playerStore.playRecentTrack(trackId)
    }

    const coverStyle = (track) => {
      const coverUrl = resolveFileUrl(track?.coverArtPath) || track?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    }

    return {
      playerStore,
      playRecentTrack,
      openLyricsForTrack,
      coverStyle,
      formatTime
    }
  },
  template: `
    <section class="stack gap-20">
      <div class="section-head">
        <div>
          <h1>首页</h1>
          <p>这里会展示你最近播放过的歌曲，方便继续收听。</p>
        </div>
      </div>

      <div v-if="!playerStore.hasRecentTracks" class="empty-state">
        还没有最近播放记录。先去本地音乐页或发现页播放一首歌，这里就会出现记录。
      </div>

      <div v-else class="track-list">
        <button
          v-for="track in playerStore.recentTracks"
          :key="track.id"
          class="track-row"
          @click="playRecentTrack(track.id)"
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
          </div>
        </button>
      </div>
    </section>
  `
})
