const fs = require('node:fs/promises')
const path = require('node:path')

const SUPPORTED_EXTENSIONS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac'])

async function walkDirectory(rootPath) {
  const entries = await fs.readdir(rootPath, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    const entryPath = path.join(rootPath, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await walkDirectory(entryPath)))
      continue
    }

    if (entry.isFile()) {
      files.push(entryPath)
    }
  }

  return files
}

async function listAudioFiles(rootPath) {
  const files = await walkDirectory(rootPath)

  return files
    .filter((filePath) => SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase()))
    .sort((left, right) => left.localeCompare(right))
}

module.exports = { listAudioFiles, SUPPORTED_EXTENSIONS }
