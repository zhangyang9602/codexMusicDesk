const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { listAudioFiles } = require('./library-scanner')
const { parseTrackMetadata, normalizeTrackRecord } = require('./metadata-parser')
const {
  createSourceId,
  isCachedTrackFresh,
  loadLibraryIndex,
  saveLibraryIndex,
  saveScanState
} = require('./library-repository')

async function getFileFingerprint(filePath) {
  const [stat, fileBuffer] = await Promise.all([fs.stat(filePath), fs.readFile(filePath)])

  return {
    path: filePath,
    fileSize: stat.size,
    mtimeMs: stat.mtimeMs,
    contentHash: crypto.createHash('sha1').update(fileBuffer).digest('hex')
  }
}

async function scanLibrary(rootPath, options = {}) {
  if (!rootPath) return []

  try {
    const stat = await fs.stat(rootPath)
    if (!stat.isDirectory()) return []
  } catch (_error) {
    return []
  }

  const audioFiles = await listAudioFiles(rootPath)
  const index = await loadLibraryIndex(options.cacheDir)
  const nextTracksByPath = {}
  const discoveredPaths = new Set(audioFiles)
  const sourceId = createSourceId(rootPath)
  const summary = {
    sourceId,
    discovered: audioFiles.length,
    parsed: 0,
    reused: 0,
    removed: Object.keys(index.tracks).filter((filePath) => !discoveredPaths.has(filePath)).length,
    failed: 0
  }
  const notifyProgress = (phase, currentPath = '') => {
    if (typeof options.onProgress === 'function') {
      options.onProgress({
        phase,
        currentPath,
        ...summary
      })
    }
  }

  notifyProgress('discovered')

  const tracks = await Promise.all(
    audioFiles.map(async (filePath) => {
      const fingerprint = await getFileFingerprint(filePath)
      const cachedTrack = index.tracks[filePath]

      if (isCachedTrackFresh(cachedTrack, fingerprint)) {
        summary.reused += 1
        nextTracksByPath[filePath] = cachedTrack
        if (typeof options.onBatch === 'function') {
          options.onBatch({
            mode: 'cached',
            tracks: [cachedTrack]
          })
        }
        notifyProgress('cached', filePath)
        return cachedTrack
      }

      summary.parsed += 1
      const metadataResult = await parseTrackMetadata(filePath, options)
      if (metadataResult.metadataParseFailed) {
        summary.failed += 1
        if (typeof options.onError === 'function') {
          options.onError({
            filePath,
            message: metadataResult.metadataParseError?.message || 'Metadata parsing failed'
          })
        }
      }
      const {
        metadataParseFailed: _metadataParseFailed,
        metadataParseError: _metadataParseError,
        ...normalizedTrack
      } = metadataResult
      const parsedTrack = {
        id: `local:${crypto.createHash('sha1').update(filePath).digest('hex')}`,
        source: 'local',
        extension: path.extname(filePath).toLowerCase(),
        path: filePath,
        fileName: path.basename(filePath),
        fileSize: fingerprint.fileSize,
        mtimeMs: fingerprint.mtimeMs,
        contentHash: fingerprint.contentHash,
        lastParsedAt: new Date().toISOString(),
        ...normalizedTrack
      }

      nextTracksByPath[filePath] = parsedTrack
      if (typeof options.onBatch === 'function') {
        options.onBatch({
          mode: 'parsed',
          tracks: [parsedTrack]
        })
      }
      notifyProgress('parsed', filePath)
      return {
        ...parsedTrack
      }
    })
  )

  await saveLibraryIndex(options.cacheDir, {
    version: 1,
    tracks: nextTracksByPath
  })

  await saveScanState(options.cacheDir, {
    id: sourceId,
    rootPath,
    lastScanAt: new Date().toISOString(),
    trackCount: tracks.length,
    status: 'complete',
    lastSummary: summary
  })

  Object.defineProperty(tracks, 'summary', {
    value: summary,
    enumerable: false
  })

  if (typeof options.onComplete === 'function') {
    options.onComplete(summary)
  }

  return tracks
}

module.exports = { scanLibrary, normalizeTrackRecord }
