import { computed, defineComponent, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayerStore } from '../stores/playerStore.js'
import { parseLyrics, getActiveLyricIndex, getLyricLineTokens } from '../utils/lyrics.js'
import { formatTime, resolveFileUrl } from '../utils/media.js'

export default defineComponent({
  name: 'LyricsView',
  setup() {
    const router = useRouter()
    const playerStore = usePlayerStore()
    const listRef = ref(null)
    const lineRefs = ref([])
    const manualScrollUntil = ref(0)
    const lyricTrack = computed(() => playerStore.lyricsPanelTrack || playerStore.currentTrack)
    const lyricLines = computed(() => parseLyrics(lyricTrack.value?.lyrics || ''))
    const lyricAlignment = computed(() => lyricTrack.value?.lyricsAlignment || null)
    const activeIndex = computed(() =>
      getActiveLyricIndex(lyricLines.value, playerStore.position, lyricAlignment.value)
    )
    const coverStyle = computed(() => {
      const coverUrl = resolveFileUrl(lyricTrack.value?.coverArtPath) || lyricTrack.value?.coverArtUrl || ''
      return coverUrl ? { backgroundImage: `url("${coverUrl}")` } : {}
    })
    const progressLabel = computed(
      () => `${formatTime(playerStore.position)} / ${formatTime(playerStore.duration)}`
    )

    const goBack = async () => {
      await router.push('/playback')
    }

    const retryLyrics = async () => {
      if (lyricTrack.value) {
        await playerStore.showLyricsForTrack(lyricTrack.value)
      }
    }

    const setLineRef = (element, index) => {
      if (element) {
        lineRefs.value[index] = element
      }
    }

    const noteManualScroll = () => {
      manualScrollUntil.value = Date.now() + 1800
    }

    const getLineCharacters = (line) => {
      return getLyricLineTokens(
        lyricLines.value,
        line.index,
        lyricAlignment.value,
        playerStore.position
      )
    }

    const getCharacterStyle = (line, character) => ({
      '--char-fill': line.index === activeIndex.value ? `${character.fillRatio * 100}%` : '0%',
      '--char-glow': line.index === activeIndex.value ? character.glowRatio : 0
    })

    const scrollActiveLine = async (nextIndex) => {
      if (nextIndex < 0 || Date.now() < manualScrollUntil.value) return
      await nextTick()
      lineRefs.value[nextIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      })
    }

    watch(activeIndex, scrollActiveLine, {
      immediate: true,
      flush: 'post'
    })

    return {
      playerStore,
      listRef,
      setLineRef,
      lyricTrack,
      lyricLines,
      activeIndex,
      coverStyle,
      progressLabel,
      goBack,
      retryLyrics,
      noteManualScroll,
      getLineCharacters,
      getCharacterStyle
    }
  },
  template: `
    <section class="lyrics-page">
      <div class="lyrics-page__header">
        <button type="button" class="lyrics-page__back ghost-button" @click="goBack">返回</button>
        <div class="lyrics-page__meta">
          <div class="lyrics-page__cover" :style="coverStyle"></div>
          <div class="stack gap-8">
            <p class="muted">当前歌词</p>
            <h1>{{ lyricTrack?.title || '未选择歌曲' }}</h1>
            <p>{{ lyricTrack?.artist || '等待选择歌曲' }}</p>
          </div>
        </div>
        <p class="lyrics-page__time muted">{{ progressLabel }}</p>
      </div>

      <div class="lyrics-page__stage">
        <div v-if="lyricTrack?.lyricsStatus === 'loading'" class="lyrics-page__status">
          <p>歌词加载中...</p>
        </div>
        <div v-else-if="lyricTrack?.lyricsStatus === 'failed'" class="lyrics-page__status">
          <p>暂无歌词</p>
          <button type="button" @click="retryLyrics">重试下载歌词</button>
        </div>
        <div
          v-else
          ref="listRef"
          class="lyrics-page__list"
          @wheel.passive="noteManualScroll"
          @touchmove.passive="noteManualScroll"
        >
          <p
            v-for="line in lyricLines"
            :key="line.index"
            :ref="(element) => setLineRef(element, line.index)"
            class="lyrics-page__line"
            :class="{ 'lyrics-page__line--active': line.index === activeIndex }"
          >
            <span
              v-for="character in getLineCharacters(line)"
              :key="character.index"
              class="lyrics-page__char"
              :class="{ 'lyrics-page__char--sung': line.index === activeIndex && character.isSung }"
              :data-text="character.text"
              :style="getCharacterStyle(line, character)"
            >{{ character.text }}</span>
          </p>
          <div v-if="lyricLines.length === 0" class="lyrics-page__status">
            <p>暂无歌词</p>
          </div>
        </div>
      </div>
    </section>
  `
})
