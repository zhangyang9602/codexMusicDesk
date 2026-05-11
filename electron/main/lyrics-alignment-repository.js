const fs = require('node:fs/promises')
const path = require('node:path')

function createAlignmentRepository(cacheDir = '') {
  const directory = path.join(cacheDir, 'lyrics-alignment')

  async function ensureDirectory() {
    await fs.mkdir(directory, { recursive: true })
  }

  function getFilePath(trackKey) {
    return path.join(directory, `${encodeURIComponent(trackKey)}.json`)
  }

  async function saveAlignment(trackKey, payload) {
    await ensureDirectory()
    await fs.writeFile(getFilePath(trackKey), `${JSON.stringify(payload, null, 2)}\n`)
  }

  async function loadAlignment(trackKey, fingerprints = {}) {
    try {
      const raw = await fs.readFile(getFilePath(trackKey), 'utf8')
      const payload = JSON.parse(raw)
      if (fingerprints.lyricHash && payload.lyricHash !== fingerprints.lyricHash) return null
      if (fingerprints.audioHash && payload.audioHash !== fingerprints.audioHash) return null
      return payload
    } catch (_error) {
      return null
    }
  }

  return {
    saveAlignment,
    loadAlignment
  }
}

module.exports = { createAlignmentRepository }
