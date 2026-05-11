const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')

const FOLDER_ARTWORK_NAMES = ['cover', 'folder', 'front']
const SUPPORTED_ARTWORK_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png'])

function extensionFromMimeType(mimeType) {
  const normalized = typeof mimeType === 'string' ? mimeType.toLowerCase() : ''
  if (normalized === 'image/png') return '.png'
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return '.jpg'
  return ''
}

function normalizeEmbeddedPicture(picture) {
  if (!picture || !picture.data) return null

  const data = Buffer.isBuffer(picture.data) ? picture.data : Buffer.from(picture.data)
  if (!data.length) return null

  const extension = extensionFromMimeType(picture.format) || '.jpg'
  return { data, extension }
}

async function findFolderArtwork(filePath) {
  const folderPath = path.dirname(filePath)
  const entries = await fs.readdir(folderPath, { withFileTypes: true })

  for (const preferredName of FOLDER_ARTWORK_NAMES) {
    for (const entry of entries) {
      if (!entry.isFile()) continue

      const extension = path.extname(entry.name).toLowerCase()
      const baseName = path.basename(entry.name, extension).toLowerCase()
      if (baseName !== preferredName || !SUPPORTED_ARTWORK_EXTENSIONS.has(extension)) continue

      return path.join(folderPath, entry.name)
    }
  }

  return null
}

async function ensureCachedArtwork(buffer, extension, artworkCacheDir) {
  if (!artworkCacheDir) return null

  await fs.mkdir(artworkCacheDir, { recursive: true })
  const coverArtHash = crypto.createHash('sha1').update(buffer).digest('hex')
  const coverArtPath = path.join(artworkCacheDir, `${coverArtHash}${extension}`)

  try {
    await fs.access(coverArtPath)
  } catch (_error) {
    await fs.writeFile(coverArtPath, buffer)
  }

  return { coverArtHash, coverArtPath }
}

async function resolveArtwork(filePath, metadata, options = {}) {
  const pictures = Array.isArray(metadata?.common?.picture) ? metadata.common.picture : []

  for (const picture of pictures) {
    const normalizedPicture = normalizeEmbeddedPicture(picture)
    if (!normalizedPicture) continue

    const cachedArtwork = await ensureCachedArtwork(
      normalizedPicture.data,
      normalizedPicture.extension,
      options.artworkCacheDir
    )

    if (cachedArtwork) {
      return {
        coverArtType: 'embedded',
        ...cachedArtwork
      }
    }
  }

  const folderArtworkPath = await findFolderArtwork(filePath).catch(() => null)
  if (folderArtworkPath) {
    const folderArtworkBuffer = await fs.readFile(folderArtworkPath).catch(() => null)
    if (folderArtworkBuffer?.length) {
      const cachedArtwork = await ensureCachedArtwork(
        folderArtworkBuffer,
        path.extname(folderArtworkPath).toLowerCase(),
        options.artworkCacheDir
      )

      if (cachedArtwork) {
        return {
          coverArtType: 'folder',
          ...cachedArtwork
        }
      }
    }
  }

  const fallbackCoverPath = options.fallbackCoverPath || ''
  if (fallbackCoverPath) {
    const fallbackArtworkBuffer = await fs.readFile(fallbackCoverPath).catch(() => null)
    if (fallbackArtworkBuffer?.length) {
      const cachedArtwork = await ensureCachedArtwork(
        fallbackArtworkBuffer,
        path.extname(fallbackCoverPath).toLowerCase() || '.png',
        options.artworkCacheDir
      )

      if (cachedArtwork) {
        return {
          coverArtType: 'fallback',
          ...cachedArtwork
        }
      }
    }
  }

  return {
    coverArtType: null,
    coverArtPath: '',
    coverArtHash: ''
  }
}

module.exports = {
  resolveArtwork,
  findFolderArtwork
}
