function normalizeNetEaseSong(song = {}) {
  const artistEntries = Array.isArray(song.ar)
    ? song.ar
    : Array.isArray(song.artists)
      ? song.artists
      : []
  const artists = artistEntries.map((item) => item.name).filter(Boolean)
  const album = song.al || song.album || {}
  const durationMs = Number.isFinite(song.dt) ? song.dt : Number.isFinite(song.duration) ? song.duration : 0

  return {
    id: `netease:${song.id}`,
    sourceType: 'netease',
    source: 'netease',
    sourceTrackId: String(song.id || ''),
    title: song.name || 'Unknown Title',
    artist: artists.join(' / ') || 'Unknown Artist',
    album: album?.name || '',
    duration: durationMs > 0 ? durationMs / 1000 : 0,
    coverArtUrl: album?.picUrl || '',
    path: '',
    streamUrl: '',
    streamUrlExpiresAt: null,
    lyrics: '',
    lyricsStatus: 'idle',
    lyricsError: ''
  }
}

module.exports = { normalizeNetEaseSong }
