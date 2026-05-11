const fs = require('node:fs/promises')
const path = require('node:path')

const CACHE_GROUPS = {
  library: {
    label: '曲库索引',
    description: '本地扫描索引和扫描状态',
    paths: ['library/index.json', 'library/scans']
  },
  artwork: {
    label: '封面缓存',
    description: '歌曲封面图片缓存',
    paths: ['library/artwork', 'library/fallback']
  },
  lyrics: {
    label: '歌词缓存',
    description: '歌词内容和歌词对齐结果',
    paths: ['cache/lyrics', 'cache/lyrics-alignment']
  },
  streams: {
    label: '在线播放缓存',
    description: '在线歌曲播放地址缓存',
    paths: ['cache/streams']
  },
  downloads: {
    label: '下载文件',
    description: '已下载歌曲文件、下载记录和任务状态',
    paths: ['cache/downloads', 'library/downloads']
  }
}

function resolveGroupPaths(userDataDir, group) {
  return (CACHE_GROUPS[group]?.paths || []).map((relativePath) => path.join(userDataDir, relativePath))
}

function isInside(parentPath, childPath) {
  const relativePath = path.relative(parentPath, childPath)
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath))
}

async function statPath(targetPath) {
  let fileCount = 0
  let bytes = 0

  async function visit(currentPath) {
    let stat
    try {
      stat = await fs.stat(currentPath)
    } catch (_error) {
      return
    }

    if (stat.isFile()) {
      fileCount += 1
      bytes += stat.size
      return
    }

    if (!stat.isDirectory()) return

    const entries = await fs.readdir(currentPath, { withFileTypes: true }).catch(() => [])
    await Promise.all(entries.map((entry) => visit(path.join(currentPath, entry.name))))
  }

  await visit(targetPath)
  return { fileCount, bytes }
}

function createEmptyStats(group) {
  return {
    key: group,
    label: CACHE_GROUPS[group].label,
    description: CACHE_GROUPS[group].description,
    fileCount: 0,
    bytes: 0
  }
}

function createCacheController(options = {}) {
  const userDataDir = options.userDataDir || ''

  async function removePath(targetPath) {
    if (!userDataDir || !isInside(userDataDir, targetPath)) {
      throw new Error('Refusing to clear cache outside user data directory')
    }
    await fs.rm(targetPath, { recursive: true, force: true })
  }

  return {
    async getStats() {
      const groups = {}
      let totalFileCount = 0
      let totalBytes = 0

      for (const group of Object.keys(CACHE_GROUPS)) {
        const groupStats = createEmptyStats(group)
        const paths = resolveGroupPaths(userDataDir, group)

        for (const targetPath of paths) {
          const stats = await statPath(targetPath)
          groupStats.fileCount += stats.fileCount
          groupStats.bytes += stats.bytes
        }

        totalFileCount += groupStats.fileCount
        totalBytes += groupStats.bytes
        groups[group] = groupStats
      }

      return {
        groups,
        total: {
          fileCount: totalFileCount,
          bytes: totalBytes
        }
      }
    },
    async clear(group) {
      if (!CACHE_GROUPS[group]) {
        throw new Error(`Unknown cache group: ${group}`)
      }

      const paths = resolveGroupPaths(userDataDir, group)
      await Promise.all(paths.map((targetPath) => removePath(targetPath)))
      return this.getStats()
    },
    async clearAll() {
      for (const group of Object.keys(CACHE_GROUPS)) {
        await this.clear(group)
      }
      return this.getStats()
    }
  }
}

module.exports = { createCacheController, CACHE_GROUPS }
