const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('resolveFileUrl returns an encoded stable file URL for Windows paths', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/utils/media.js')).href
  const mediaUtils = await import(moduleUrl)

  const href = mediaUtils.resolveFileUrl('E:\\音乐\\陈势安 - 天后.mp3')

  assert.equal(href, 'file:///E:/%E9%9F%B3%E4%B9%90/%E9%99%88%E5%8A%BF%E5%AE%89%20-%20%E5%A4%A9%E5%90%8E.mp3')
})
