const fs = require('node:fs/promises')
const path = require('node:path')

const crypto = require('node:crypto')

const INDEX_FILE_NAME = 'index.json'
const SCANS_DIRECTORY_NAME = 'scans'

function createSourceId(rootPath) {
  return `local-source:${crypto.createHash('sha1').update(rootPath).digest('hex')}`
}

async function loadLibraryIndex(cacheDir) {
  if (!cacheDir) {
    return {
      version: 1,
      tracks: {}
    }
  }

  try {
    const indexPath = path.join(cacheDir, INDEX_FILE_NAME)
    const rawIndex = await fs.readFile(indexPath, 'utf8')
    const index = JSON.parse(rawIndex)

    return {
      version: 1,
      tracks: index && typeof index.tracks === 'object' && index.tracks ? index.tracks : {}
    }
  } catch (_error) {
    return {
      version: 1,
      tracks: {}
    }
  }
}

async function saveLibraryIndex(cacheDir, index) {
  if (!cacheDir) return

  await fs.mkdir(cacheDir, { recursive: true })
  const indexPath = path.join(cacheDir, INDEX_FILE_NAME)
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    tracks: index.tracks || {}
  }

  await fs.writeFile(indexPath, `${JSON.stringify(payload, null, 2)}\n`)
}

async function saveScanState(cacheDir, sourceState) {
  if (!cacheDir || !sourceState?.id) return

  const scansDir = path.join(cacheDir, SCANS_DIRECTORY_NAME)
  await fs.mkdir(scansDir, { recursive: true })
  const scanStatePath = path.join(scansDir, `${sourceState.id}.json`)

  await fs.writeFile(scanStatePath, `${JSON.stringify(sourceState, null, 2)}\n`)
}

async function loadScanState(cacheDir, sourceId) {
  if (!cacheDir || !sourceId) return null

  try {
    const scanStatePath = path.join(cacheDir, SCANS_DIRECTORY_NAME, `${sourceId}.json`)
    const rawScanState = await fs.readFile(scanStatePath, 'utf8')
    return JSON.parse(rawScanState)
  } catch (_error) {
    return null
  }
}

async function listCachedTracks(cacheDir) {
  const index = await loadLibraryIndex(cacheDir)
  return Object.values(index.tracks || {}).sort((left, right) => {
    const leftKey = [
      left.artist || '',
      left.album || '',
      String(left.discNumber || 0).padStart(3, '0'),
      String(left.trackNumber || 0).padStart(3, '0'),
      left.title || ''
    ].join('\u0000')
    const rightKey = [
      right.artist || '',
      right.album || '',
      String(right.discNumber || 0).padStart(3, '0'),
      String(right.trackNumber || 0).padStart(3, '0'),
      right.title || ''
    ].join('\u0000')

    return leftKey.localeCompare(rightKey)
  })
}

function isCachedTrackFresh(cachedTrack, fingerprint) {
  return (
    cachedTrack?.path === fingerprint.path &&
    cachedTrack.fileSize === fingerprint.fileSize &&
    cachedTrack.mtimeMs === fingerprint.mtimeMs
  )
}

module.exports = {
  createSourceId,
  loadLibraryIndex,
  loadScanState,
  listCachedTracks,
  saveLibraryIndex,
  saveScanState,
  isCachedTrackFresh
}
