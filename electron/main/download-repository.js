const fs = require('node:fs/promises')
const path = require('node:path')

function createDownloadRepository(cacheDir = '') {
  const downloadsDir = path.join(cacheDir, 'downloads')
  const jobsDir = path.join(downloadsDir, 'jobs')
  const recordsDir = path.join(downloadsDir, 'records')

  async function ensureDirs() {
    await fs.mkdir(jobsDir, { recursive: true })
    await fs.mkdir(recordsDir, { recursive: true })
  }

  function jobPath(id) {
    return path.join(jobsDir, `${encodeURIComponent(id)}.json`)
  }

  function recordPath(trackKey) {
    return path.join(recordsDir, `${encodeURIComponent(trackKey)}.json`)
  }

  async function saveDownloadJob(job) {
    await ensureDirs()
    await fs.writeFile(jobPath(job.id), `${JSON.stringify(job, null, 2)}\n`)
  }

  async function loadDownloadJob(id) {
    try {
      const raw = await fs.readFile(jobPath(id), 'utf8')
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  async function clearDownloadJob(id) {
    try {
      await fs.unlink(jobPath(id))
    } catch {}
  }

  async function saveDownloadedTrack(record) {
    await ensureDirs()
    await fs.writeFile(recordPath(record.trackKey), `${JSON.stringify(record, null, 2)}\n`)
  }

  async function loadDownloadedTrack(trackKey) {
    try {
      const raw = await fs.readFile(recordPath(trackKey), 'utf8')
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  return {
    saveDownloadJob,
    loadDownloadJob,
    clearDownloadJob,
    saveDownloadedTrack,
    loadDownloadedTrack
  }
}

module.exports = { createDownloadRepository }
