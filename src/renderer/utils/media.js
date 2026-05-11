export function formatTime(value) {
  const totalSeconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function resolveFileUrl(filePath) {
  if (!filePath) return ''
  const normalizedPath = filePath.replace(/\\/g, '/')
  const pathname = normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`
  return new URL(pathname, 'file://').href
}
