const path = require('node:path')
const { resolveArtwork } = require('./artwork-cache')

let musicMetadataModulePromise = null

async function loadMusicMetadataParser() {
  if (!musicMetadataModulePromise) {
    musicMetadataModulePromise = import('music-metadata').catch(() => null)
  }

  const musicMetadata = await musicMetadataModulePromise
  return typeof musicMetadata?.parseFile === 'function' ? musicMetadata.parseFile : null
}

function parseTrackName(filename) {
  const stem = filename.replace(path.extname(filename), '')
  const parts = stem.split(' - ')

  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Unknown Artist',
      title: parts.slice(1).join(' - ').trim() || stem
    }
  }

  return {
    artist: 'Unknown Artist',
    title: stem
  }
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

function normalizeTextValue(value) {
  if (typeof value === 'string') return normalizeString(value)
  if (value && typeof value === 'object') {
    return normalizeString(value.text) || normalizeString(value.description)
  }

  return ''
}

function pickFirstText(value) {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const normalized = normalizeTextValue(entry)
      if (normalized) return normalized
    }
    return ''
  }

  return normalizeTextValue(value)
}

function normalizeTextList(value) {
  if (!Array.isArray(value)) return []

  return value
    .map((entry) => normalizeTextValue(entry))
    .filter(Boolean)
}

function normalizeInteger(value) {
  return Number.isInteger(value) ? value : null
}

async function readAudioMetadata(filePath, parseAudioMetadata) {
  if (typeof parseAudioMetadata !== 'function') {
    return {
      metadata: null,
      failed: false,
      error: null
    }
  }

  try {
    return {
      metadata: await parseAudioMetadata(filePath),
      failed: false,
      error: null
    }
  } catch (_error) {
    return {
      metadata: null,
      failed: true,
      error: _error instanceof Error ? _error : new Error(String(_error))
    }
  }
}

function normalizeTrackRecord(filePath, metadata) {
  const fallback = parseTrackName(path.basename(filePath))
  const common = metadata?.common ?? {}
  const format = metadata?.format ?? {}
  const genres = normalizeTextList(common.genre)
  const comments = normalizeTextList(common.comment)
  const lyricLines = normalizeTextList(common.lyrics)

  return {
    title: normalizeString(common.title) || fallback.title,
    artist: normalizeString(common.artist) || pickFirstText(common.artists) || fallback.artist,
    album: normalizeString(common.album) || path.basename(path.dirname(filePath)),
    albumArtist: normalizeString(common.albumartist),
    composer: pickFirstText(common.composer),
    genre: genres,
    year: normalizeInteger(common.year),
    trackNumber: normalizeInteger(common.track?.no),
    discNumber: normalizeInteger(common.disk?.no),
    duration: Number.isFinite(format.duration) && format.duration >= 0 ? format.duration : 0,
    bitrate: Number.isFinite(format.bitrate) && format.bitrate >= 0 ? format.bitrate : null,
    sampleRate: Number.isFinite(format.sampleRate) && format.sampleRate >= 0 ? format.sampleRate : null,
    lyrics: lyricLines.join('\n'),
    comment: comments.join('\n')
  }
}

async function parseTrackMetadata(filePath, options = {}) {
  const parseFileFromMetadata = options.parseAudioMetadata ? null : await loadMusicMetadataParser()
  const parseAudioMetadata =
    options.parseAudioMetadata ||
    (parseFileFromMetadata ? (targetPath) => parseFileFromMetadata(targetPath, { duration: true }) : null)

  const { metadata, failed, error } = await readAudioMetadata(filePath, parseAudioMetadata)
  const trackRecord = normalizeTrackRecord(filePath, metadata)
  const artwork = await resolveArtwork(filePath, metadata, options)

  return {
    ...trackRecord,
    ...artwork,
    metadataParseFailed: failed,
    metadataParseError: error
  }
}

module.exports = {
  loadMusicMetadataParser,
  parseTrackMetadata,
  normalizeTrackRecord
}
