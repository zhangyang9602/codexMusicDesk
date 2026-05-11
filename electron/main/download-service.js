const axios = require('axios')
const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { Readable } = require('node:stream')
const { createTrackKey } = require('./lyrics-repository')
const { createDownloadRepository } = require('./download-repository')
const { loadLibraryIndex, saveLibraryIndex } = require('./library-repository')

function sanitizeName(value = '') {
  return String(value)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function inferExtensionFromUrl(url = '') {
  try {
    const ext = path.extname(new URL(url).pathname).toLowerCase()
    if (ext && ext.length <= 5) return ext
  } catch {}
  return '.mp3'
}

function buildBaseFileName(track = {}) {
  const artist = sanitizeName(track.artist || '')
  const title = sanitizeName(track.title || '')
  if (artist && title) return `${artist} - ${title}`
  if (title) return title
  return `track-${String(track.id || '').slice(-8) || 'download'}`
}

async function ensureUniqueFilePath(filePath) {
  const parsed = path.parse(filePath)
  let candidate = filePath
  let counter = 1

  for (;;) {
    try {
      await fs.access(candidate)
      candidate = path.join(parsed.dir, `${parsed.name} (${counter})${parsed.ext}`)
      counter += 1
    } catch {
      return candidate
    }
  }
}

async function upsertDownloadedTrackIntoLibrary(cacheDir, track) {
  const index = await loadLibraryIndex(cacheDir)
  index.tracks[track.path] = track
  await saveLibraryIndex(cacheDir, index)
}

async function writeStreamToFile(source, filePath, onProgress = () => {}, signal) {
  if (Buffer.isBuffer(source) || typeof source === 'string') {
    const buffer = Buffer.isBuffer(source) ? source : Buffer.from(source)
    if (signal?.aborted) {
      throw new Error('download canceled')
    }
    await fs.writeFile(filePath, buffer)
    onProgress(buffer.length, buffer.length)
    return buffer.length
  }

  if (source instanceof Readable || (source && typeof source.pipe === 'function')) {
    let written = 0
    await new Promise((resolve, reject) => {
      const output = require('node:fs').createWriteStream(filePath)
      const abortHandler = () => {
        source.destroy?.(new Error('download canceled'))
        output.destroy(new Error('download canceled'))
        reject(new Error('download canceled'))
      }

      if (signal) {
        if (signal.aborted) {
          abortHandler()
          return
        }
        signal.addEventListener('abort', abortHandler, { once: true })
      }

      source.on('data', (chunk) => {
        written += chunk.length
        onProgress(written, 0)
      })
      source.on('error', reject)
      output.on('error', reject)
      output.on('finish', resolve)
      output.on('close', () => {
        if (signal) signal.removeEventListener('abort', abortHandler)
      })
      source.pipe(output)
    })
    return written
  }

  throw new Error('Unsupported stream payload')
}

function createDownloadService(options = {}) {
  const cacheDir = options.cacheDir || ''
  const libraryCacheDir = options.libraryCacheDir || ''
  const repository = createDownloadRepository(cacheDir)
  const resolveStreamUrl = options.resolveStreamUrl || (async () => null)
  const fetchStream = options.fetchStream || (async (url) => axios.get(url, { responseType: 'stream', timeout: 30000 }).then((response) => response.data))
  const onLibraryRefresh = options.onLibraryRefresh || (async () => undefined)
  const downloadsDir = options.downloadsDir || path.join(libraryCacheDir || cacheDir || '.', 'downloads', 'files')
  const activeJobs = new Map()

  async function ensureDownloadsDir() {
    await fs.mkdir(downloadsDir, { recursive: true })
  }

  async function recordStatus(jobId, patch) {
    const current = (await repository.loadDownloadJob(jobId)) || {}
    const next = { ...current, ...patch }
    await repository.saveDownloadJob(next)
    return next
  }

  async function buildDownloadedRecord(trackKey, track, downloadPath, fileName) {
    return {
      id: `local:${crypto.createHash('sha1').update(downloadPath).digest('hex')}`,
      sourceType: 'local',
      source: 'local',
      path: downloadPath,
      fileName,
      fileSize: 0,
      mtimeMs: Date.now(),
      contentHash: '',
      lastParsedAt: new Date().toISOString(),
      title: track.title || '',
      artist: track.artist || '',
      album: track.album || '',
      albumArtist: track.albumArtist || '',
      composer: track.composer || '',
      genre: Array.isArray(track.genre) ? [...track.genre] : [],
      year: Number.isInteger(track.year) ? track.year : null,
      trackNumber: Number.isInteger(track.trackNumber) ? track.trackNumber : null,
      discNumber: Number.isInteger(track.discNumber) ? track.discNumber : null,
      duration: Number.isFinite(track.duration) ? track.duration : 0,
      bitrate: Number.isFinite(track.bitrate) ? track.bitrate : null,
      sampleRate: Number.isFinite(track.sampleRate) ? track.sampleRate : null,
      lyrics: track.lyrics || '',
      lyricsStatus: track.lyricsStatus || 'idle',
      lyricsError: '',
      downloadStatus: 'ready',
      downloadError: '',
      downloadPath,
      trackKey,
      sourceTrackId: track.sourceTrackId || '',
      coverArtType: track.coverArtType || '',
      coverArtHash: track.coverArtHash || '',
      coverArtPath: track.coverArtPath || '',
      coverArtUrl: track.coverArtUrl || ''
    }
  }

  return {
    async downloadTrack(track = {}) {
      const trackKey = createTrackKey(track)
      const existing = await repository.loadDownloadedTrack(trackKey)
      if (existing?.downloadPath) {
        return { status: 'ready', ...existing }
      }

      const jobId = `download:${trackKey}`
      const job = {
        id: jobId,
        trackKey,
        track,
        status: 'downloading',
        outputPath: '',
        bytesWritten: 0,
        contentLength: 0,
        startedAt: new Date().toISOString(),
        finishedAt: '',
        errorMessage: ''
      }
      const controller = new AbortController()
      activeJobs.set(jobId, controller)
      await repository.saveDownloadJob(job)

      try {
        await ensureDownloadsDir()
        const stream = await resolveStreamUrl(track)
        if (!stream?.url) {
          throw new Error('stream unavailable')
        }

        const extension = inferExtensionFromUrl(stream.url)
        const baseName = buildBaseFileName(track)
        const downloadPath = await ensureUniqueFilePath(path.join(downloadsDir, `${baseName}${extension}`))
        const payload = await fetchStream(stream.url, track, { signal: controller.signal })
        const bytesWritten = await writeStreamToFile(payload, downloadPath, async (written, total) => {
          await recordStatus(jobId, {
            status: 'downloading',
            outputPath: downloadPath,
            bytesWritten: written,
            contentLength: total || 0
          })
        }, controller.signal)

        const record = await buildDownloadedRecord(trackKey, track, downloadPath, path.basename(downloadPath))
        record.fileSize = bytesWritten
        record.contentHash = crypto.createHash('sha1').update(await fs.readFile(downloadPath)).digest('hex')
        await repository.saveDownloadedTrack(record)

        if (libraryCacheDir) {
          await upsertDownloadedTrackIntoLibrary(libraryCacheDir, record)
        }

        await recordStatus(jobId, {
          status: 'ready',
          outputPath: downloadPath,
          bytesWritten,
          contentLength: bytesWritten,
          finishedAt: new Date().toISOString(),
          errorMessage: ''
        })
        await repository.clearDownloadJob(jobId)
        activeJobs.delete(jobId)
        await onLibraryRefresh(record)
        return { status: 'ready', ...record }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        await recordStatus(jobId, {
          status: errorMessage === 'download canceled' ? 'canceled' : 'failed',
          errorMessage,
          finishedAt: new Date().toISOString()
        })
        activeJobs.delete(jobId)
        return { status: errorMessage === 'download canceled' ? 'canceled' : 'failed', trackKey, errorMessage }
      }
    },
    async getStatus(trackKey) {
      return repository.loadDownloadedTrack(trackKey)
    },
    async cancel(jobId) {
      const controller = activeJobs.get(jobId)
      if (controller) {
        controller.abort()
        activeJobs.delete(jobId)
        await recordStatus(jobId, {
          status: 'canceled',
          errorMessage: 'download canceled',
          finishedAt: new Date().toISOString()
        })
        await repository.clearDownloadJob(jobId)
        return { status: 'canceled' }
      }
      return { status: 'missing' }
    }
  }
}

module.exports = { createDownloadService }
