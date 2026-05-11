const TIMESTAMP_PATTERN = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g

function parseTimestamp(minutes, seconds, fraction = '0') {
  const normalizedFraction = fraction.padEnd(3, '0').slice(0, 3)
  return Number(minutes) * 60_000 + Number(seconds) * 1_000 + Number(normalizedFraction)
}

export function parseLyrics(rawLyrics = '') {
  const entries = []
  const sourceLines = String(rawLyrics)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  for (const sourceLine of sourceLines) {
    const timestamps = [...sourceLine.matchAll(TIMESTAMP_PATTERN)]
    const text = sourceLine.replace(TIMESTAMP_PATTERN, '').trim()

    if (timestamps.length === 0) {
      entries.push({ timeMs: null, text: sourceLine })
      continue
    }

    for (const timestamp of timestamps) {
      entries.push({
        timeMs: parseTimestamp(timestamp[1], timestamp[2], timestamp[3]),
        text
      })
    }
  }

  return entries
    .sort((first, second) => {
      if (first.timeMs === null || second.timeMs === null) {
        return 0
      }
      return first.timeMs - second.timeMs
    })
    .map((line, index) => ({ index, ...line }))
}

function getAlignedLineRange(alignment = null, lineIndex = -1) {
  const line = alignment?.lines?.find((item) => item.index === lineIndex)
  if (!line?.tokens?.length) return null

  const startToken = line.tokens.find((token) => Number.isFinite(token.startMs))
  const endToken = [...line.tokens].reverse().find((token) => Number.isFinite(token.endMs))
  return {
    startMs: Number.isFinite(startToken?.startMs) ? startToken.startMs : null,
    endMs: Number.isFinite(endToken?.endMs) ? endToken.endMs : null
  }
}

export function getActiveLyricIndex(lines = [], positionSeconds = 0, alignment = null) {
  const positionMs = Number(positionSeconds) * 1_000
  let activeIndex = -1

  for (const line of lines) {
    const alignedRange = getAlignedLineRange(alignment, line.index)
    if (alignedRange) {
      if (alignedRange.startMs <= positionMs && positionMs < alignedRange.endMs) {
        return line.index
      }
      if (alignedRange.endMs <= positionMs) {
        activeIndex = line.index
      }
      continue
    }

    if (line.timeMs !== null && line.timeMs <= positionMs) {
      activeIndex = line.index
    }
  }

  return activeIndex
}

function getNextTimedLine(lines, currentLineIndex) {
  return lines.find((line) => line.index > currentLineIndex && line.timeMs !== null) || null
}

function getCharacterWeight(character) {
  if (!character.trim()) return 0.05
  if (/^[\p{P}\p{S}]$/u.test(character)) return 0.5
  return 1
}

function roundRatio(value) {
  return Math.round(value * 1000) / 1000
}

function easeLyricProgress(progress) {
  if (progress <= 0) return 0
  if (progress >= 1) return 1
  return progress * progress * (3 - 2 * progress)
}

function mapTokensToProgress(tokens = [], positionSeconds = 0) {
  const positionMs = Number(positionSeconds) * 1_000

  return tokens.map((token, index) => {
    const startMs = Number.isFinite(token.startMs) ? token.startMs : null
    const endMs = Number.isFinite(token.endMs) ? token.endMs : null
    const durationMs = Math.max((endMs ?? 0) - (startMs ?? 0), 1)
    const rawProgress = startMs === null || endMs === null ? 0 : (positionMs - startMs) / durationMs
    const fillRatio = Math.min(Math.max(rawProgress, 0), 1)
    const glowRatio = fillRatio > 0 ? 1 : startMs !== null && positionMs >= startMs - durationMs * 0.25 ? 0.25 : 0

    return {
      index,
      text: token.text,
      kind: token.kind || 'word',
      isSung: endMs !== null && positionMs >= endMs,
      fillRatio: roundRatio(fillRatio),
      glowRatio: roundRatio(glowRatio)
    }
  })
}

export function getLyricLineCharacters(lines = [], lineIndex = -1, positionSeconds = 0) {
  const line = lines.find((item) => item.index === lineIndex)
  if (!line) return []

  const characters = Array.from(line.text)
  if (line.timeMs === null || characters.length === 0) {
    return characters.map((text, index) => ({ index, text, isSung: false, fillRatio: 0, glowRatio: 0 }))
  }

  const positionMs = Number(positionSeconds) * 1_000
  const nextTimedLine = getNextTimedLine(lines, line.index)
  const lineEndMs = nextTimedLine?.timeMs ?? positionMs
  const durationMs = Math.max(lineEndMs - line.timeMs, 1)
  const linearProgress = nextTimedLine
    ? Math.min(Math.max((positionMs - line.timeMs) / durationMs, 0), 1)
    : positionMs >= line.timeMs
      ? 1
      : 0
  const lineProgress = easeLyricProgress(linearProgress)
  const weights = characters.map(getCharacterWeight)
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1
  let consumedWeight = totalWeight * lineProgress
  let previousCharactersComplete = true

  return characters.map((text, index) => {
    const weight = weights[index]
    const remainingBeforeCharacter = consumedWeight
    const fillRatio = Math.min(Math.max(consumedWeight / weight, 0), 1)
    consumedWeight -= weight
    const glowRatio = fillRatio > 0 ? 1 : remainingBeforeCharacter > -weight * 1.25 ? 0.25 : 0

    const character = {
      index,
      text,
      isSung: previousCharactersComplete && fillRatio >= 1,
      fillRatio: roundRatio(fillRatio),
      glowRatio: roundRatio(glowRatio)
    }
    previousCharactersComplete = previousCharactersComplete && fillRatio >= 1
    return character
  })
}

export function getLyricLineTokens(lines = [], lineIndex = -1, alignment = null, positionSeconds = 0) {
  const line = lines.find((item) => item.index === lineIndex)
  if (!line) return []

  const alignedLine = alignment?.lines?.find((item) => item.index === lineIndex)
  if (alignedLine?.tokens?.length) {
    return mapTokensToProgress(alignedLine.tokens, positionSeconds)
  }

  return getLyricLineCharacters(lines, lineIndex, positionSeconds)
}
