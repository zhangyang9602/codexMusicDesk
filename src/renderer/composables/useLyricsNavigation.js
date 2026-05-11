export function useLyricsNavigation(playerStore, router) {
  const openLyricsForTrack = async (track) => {
    if (!track) return null
    await playerStore.showLyricsForTrack(track)
    return router.push('/lyrics')
  }

  const openCurrentLyrics = async () => {
    if (!playerStore.currentTrack) return null
    return openLyricsForTrack(playerStore.currentTrack)
  }

  return {
    openLyricsForTrack,
    openCurrentLyrics
  }
}
