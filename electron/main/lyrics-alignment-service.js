const crypto = require('node:crypto')
const { createTrackKey } = require('./lyrics-repository')
const { createAlignmentRepository } = require('./lyrics-alignment-repository')

const TIMESTAMP_PATTERN = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g

function parseTimestamp(minutes, seconds, fraction = '0') {
  const normalizedFraction = fraction.padEnd(3, '0').slice(0, 3)
  return Number(minutes) * 60_000 + Number(seconds) * 1_000 + Number(normalizedFraction)
}

function hashText(value = '') {
  return crypto.createHash('sha1').update(String(value)).digest('hex')
}

function parseLyricLines(rawLyrics = '') {
  const sourceLines = String(rawLyrics)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  return sourceLines.map((sourceLine, index) => {
    const timestamps = [...sourceLine.matchAll(TIMESTAMP_PATTERN)]
    const text = sourceLine.replace(TIMESTAMP_PATTERN, '').trim()
    return {
      index,
      timeMs: timestamps.length > 0 ? parseTimestamp(timestamps[0][1], timestamps[0][2], timestamps[0][3]) : null,
      text
    }
  })
}

function isCjkCharacter(character) {
  return /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u.test(character)
}

function tokenizeLine(text = '') {
  const tokens = []
  const source = Array.from(String(text))
  let wordBuffer = ''

  const flushWordBuffer = () => {
    if (!wordBuffer) return
    tokens.push({ text: wordBuffer, kind: 'word', weight: Math.max(wordBuffer.length, 1) })
    wordBuffer = ''
  }

  for (const character of source) {
    if (!character.trim()) {
      flushWordBuffer()
      tokens.push({ text: character, kind: 'space', weight: 0.1 })
      continue
    }

    if (isCjkCharacter(character)) {
      flushWordBuffer()
      tokens.push({ text: character, kind: 'char', weight: 1 })
      continue
    }

    if (/^[\p{P}\p{S}]$/u.test(character)) {
      flushWordBuffer()
      tokens.push({ text: character, kind: 'punctuation', weight: 0.35 })
      continue
    }

    wordBuffer += character
  }

  flushWordBuffer()
  return tokens
}

function estimateLineDurationMs(text = '') {
  const tokenCount = tokenizeLine(text).length
  return Math.max(700 + tokenCount * 160, 900)
}

function buildTokenTimeline(tokens, startMs, endMs) {
  const safeStartMs = Number.isFinite(startMs) ? startMs : 0
  const safeEndMs = Number.isFinite(endMs) ? Math.max(endMs, safeStartMs + 1) : safeStartMs + estimateLineDurationMs('')
  const spanMs = Math.max(safeEndMs - safeStartMs, 1)
  const totalWeight = tokens.reduce((sum, token) => sum + token.weight, 0) || 1
  let cursor = safeStartMs

  return tokens.map((token, index) => {
    const segmentMs = token.kind === 'space' ? 0 : Math.max(Math.round((spanMs * token.weight) / totalWeight), 1)
    const tokenStartMs = cursor
    const tokenEndMs = token.kind === 'space'
      ? cursor
      : index === tokens.length - 1
        ? safeEndMs
        : Math.min(safeEndMs, cursor + segmentMs)
    if (token.kind !== 'space') {
      cursor = tokenEndMs
    }
    return {
      index,
      text: token.text,
      kind: token.kind,
      startMs: tokenStartMs,
      endMs: tokenEndMs,
      confidence: 0.55
    }
  })
}

function createLyricsAlignmentService(options = {}) {
  const repository = createAlignmentRepository(options.cacheDir || '')

  function resolveAudioHash(track = {}) {
    return hashText([track.path || '', track.streamUrl || '', track.mtimeMs || 0, track.duration || 0].join('|'))
  }

  function generateAlignment(track = {}) {
    const trackKey = createTrackKey(track)
    const lyricHash = hashText(track.lyrics || '')
    const audioHash = resolveAudioHash(track)
    const lines = parseLyricLines(track.lyrics || '')
    const durationMs = Number.isFinite(track.duration) && track.duration > 0 ? track.duration * 1000 : 0
    const timedLines = lines.filter((line) => Number.isFinite(line.timeMs))

    if (timedLines.length === 0) {
      const estimatedTotal = lines.reduce((sum, line) => sum + estimateLineDurationMs(line.text), 0) || 1
      let cursor = 0
      const lineTimings = lines.map((line) => {
        const lineDuration = durationMs
          ? Math.max(Math.round((durationMs * estimateLineDurationMs(line.text)) / estimatedTotal), 1)
          : estimateLineDurationMs(line.text)
        const startMs = cursor
        const endMs = cursor + lineDuration
        cursor = endMs

        return {
          index: line.index,
          timeMs: line.timeMs,
          text: line.text,
          tokens: buildTokenTimeline(tokenizeLine(line.text), startMs, endMs)
        }
      })

      return {
        trackKey,
        lyricHash,
        audioHash,
        generatedAt: new Date().toISOString(),
        lines: lineTimings
      }
    }

    const lineTimings = lines.map((line) => {
      const tokens = tokenizeLine(line.text)
      const nextTimedLine = timedLines.find((candidate) => candidate.index > line.index) || null
      const previousTimedLine = [...timedLines].reverse().find((candidate) => candidate.index < line.index) || null
      const startMs = Number.isFinite(line.timeMs)
        ? line.timeMs
        : previousTimedLine
          ? previousTimedLine.timeMs + estimateLineDurationMs(previousTimedLine.text)
          : 0
      const endMs = nextTimedLine
        ? nextTimedLine.timeMs
        : durationMs && Number.isFinite(startMs)
          ? durationMs
          : startMs + estimateLineDurationMs(line.text)

      return {
        index: line.index,
        timeMs: line.timeMs,
        text: line.text,
        tokens: buildTokenTimeline(tokens, startMs, endMs)
      }
    })

    return {
      trackKey,
      lyricHash,
      audioHash,
      generatedAt: new Date().toISOString(),
      lines: lineTimings
    }
  }

  return {
    async saveAlignment(payload) {
      await repository.saveAlignment(payload.trackKey, payload)
    },
    async getAlignment(track = {}) {
      if (!track?.lyrics) {
        return {
          status: 'missing',
          trackKey: createTrackKey(track),
          lyricHash: hashText(''),
          audioHash: resolveAudioHash(track),
          lines: []
        }
      }

      const trackKey = createTrackKey(track)
      const lyricHash = hashText(track.lyrics || '')
      const audioHash = resolveAudioHash(track)
      const cached = await repository.loadAlignment(trackKey, { lyricHash, audioHash })
      if (cached) {
        return { status: 'ready', ...cached }
      }

      const generated = generateAlignment(track)
      await repository.saveAlignment(trackKey, generated)
      return { status: 'ready', ...generated }
    }
  }
}

module.exports = { createLyricsAlignmentService }
