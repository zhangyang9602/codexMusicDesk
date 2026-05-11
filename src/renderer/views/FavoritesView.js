import { defineComponent } from 'vue'
import { useFavoritesStore } from '../stores/favoritesStore.js'
import { usePlayerStore } from '../stores/playerStore.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'FavoritesView',
  setup() {
    const favoritesStore = useFavoritesStore()
    const playerStore = usePlayerStore()

    const playFavorite = async (track, index) => {
      const loaded = await playerStore.loadQueue(favoritesStore.filteredItems, index)
      if (!loaded) return
      await playerStore.play(track)
    }

    const toggleFavorite = async (track) => {
      await favoritesStore.toggle(track)
    }

    const coverStyle = (track) => {
      const coverUrl = resolveFileUrl(track?.coverArtPath) || track?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    }

    return {
      favoritesStore,
      playFavorite,
      toggleFavorite,
      coverStyle,
      formatTime
    }
  },
  template: `
    <section class="stack gap-20">
      <div class="section-head">
        <div>
          <h1>收藏</h1>
          <p>集中查看你收藏的本地与在线歌曲。</p>
        </div>
        <strong>{{ favoritesStore.filteredItems.length }} 首</strong>
      </div>

      <div class="controls">
        <input
          v-model="favoritesStore.searchQuery"
          class="path-input"
          placeholder="搜索歌曲、歌手或专辑"
        />
        <select v-model="favoritesStore.sourceFilter">
          <option value="all">全部来源</option>
          <option value="local">本地</option>
          <option value="online">在线</option>
        </select>
        <select v-model="favoritesStore.downloadedFilter">
          <option value="all">全部状态</option>
          <option value="downloaded">仅已下载</option>
        </select>
        <select v-model="favoritesStore.sortMode">
          <option value="recent">最近收藏</option>
          <option value="song">歌曲信息</option>
        </select>
      </div>

      <p v-if="favoritesStore.error" class="error-text">{{ favoritesStore.error }}</p>

      <div v-if="!favoritesStore.hasItems" class="empty-state">
        还没有收藏歌曲。
      </div>

      <div v-else-if="favoritesStore.filteredItems.length === 0" class="empty-state">
        当前筛选条件下没有结果。
      </div>

      <div v-else class="track-list">
        <div
          v-for="(track, index) in favoritesStore.filteredItems"
          :key="track.id"
          class="track-row"
        >
          <div class="track-card-main">
            <div class="track-cover" :style="coverStyle(track)"></div>
            <div class="track-main">
              <strong>{{ track.title }}</strong>
              <span class="muted">{{ track.artist }}</span>
              <span class="muted">{{ track.sourceType === 'local' ? '本地' : '在线' }}</span>
            </div>
          </div>
          <div class="track-meta">
            <span>{{ track.album }}</span>
            <span class="muted">{{ formatTime(track.duration) }}</span>
            <span class="muted" v-if="track.downloadStatus === 'ready'">已下载</span>
            <div class="controls">
              <button @click="playFavorite(track, index)">播放</button>
              <button @click="toggleFavorite(track)">取消收藏</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  `
})
