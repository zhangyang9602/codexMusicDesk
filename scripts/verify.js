const fs = require('node:fs')
const path = require('node:path')

const required = [
  'index.html',
  'electron/main/index.js',
  'electron/preload/index.js',
  'src/renderer/main.js',
  'src/renderer/shell/AppShell.js'
]

const missing = required.filter((file) => !fs.existsSync(path.join(process.cwd(), file)))

if (missing.length > 0) {
  console.error(`Missing required files: ${missing.join(', ')}`)
  process.exit(1)
}

console.log('Project structure looks good.')

