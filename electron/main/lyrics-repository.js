const fs = require('node:fs/promises')
const path = require('node:path')

function createTrackKey(track = {}) {
  if (track.sourceType === 'netease' && track.sourceTrackId) {
    return `netease:${track.sourceTrackId}`
  }
  return track.id || `${track.sourceType || 'unknown'}:${track.title || ''}:${track.artist || ''}`
}

async function loadLyric(cacheDir, trackKey) {
  try {
    const filePath = path.join(cacheDir, 'lyrics', `${encodeURIComponent(trackKey)}.json`)
    const content = await fs.readFile(filePath, 'utf8')
    return JSON.parse(content)
  } catch (_error) {
    return null
  }
}

async function saveLyric(cacheDir, lyricRecord) {
  const dir = path.join(cacheDir, 'lyrics')
  await fs.mkdir(dir, { recursive: true })
  const filePath = path.join(dir, `${encodeURIComponent(lyricRecord.trackKey)}.json`)
  await fs.writeFile(filePath, `${JSON.stringify(lyricRecord, null, 2)}\n`)
}

module.exports = { createTrackKey, loadLyric, saveLyric }
