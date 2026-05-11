const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

test('index.html loads renderer stylesheet via link tag', () => {
  const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8')

  assert.match(html, /<link\s+rel="stylesheet"\s+href="\.\/src\/renderer\/styles\/app\.css"\s*\/?>/)
})

test('renderer entry does not import css as a browser module', () => {
  const mainSource = fs.readFileSync(path.join(process.cwd(), 'src/renderer/main.js'), 'utf8')

  assert.doesNotMatch(mainSource, /import\s+['"]\.\/styles\/app\.css['"]/)
})
