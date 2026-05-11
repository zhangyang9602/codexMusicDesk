const fs = require('node:fs/promises')
const path = require('node:path')

function createStreamTrackKey(track = {}) {
  if (track.sourceType === 'netease' && track.sourceTrackId) {
    return `netease:${track.sourceTrackId}`
  }

  return `netease:${track.title || ''}:${track.artist || ''}`
}

async function loadStreamUrlRecord(cacheDir, trackKey) {
  try {
    const filePath = path.join(cacheDir, 'streams', `${encodeURIComponent(trackKey)}.json`)
    const content = await fs.readFile(filePath, 'utf8')
    return JSON.parse(content)
  } catch (_error) {
    return null
  }
}

async function saveStreamUrlRecord(cacheDir, record) {
  const dir = path.join(cacheDir, 'streams')
  await fs.mkdir(dir, { recursive: true })
  const filePath = path.join(dir, `${encodeURIComponent(record.trackKey)}.json`)
  await fs.writeFile(filePath, `${JSON.stringify(record, null, 2)}\n`)
}

module.exports = {
  createStreamTrackKey,
  loadStreamUrlRecord,
  saveStreamUrlRecord
}
