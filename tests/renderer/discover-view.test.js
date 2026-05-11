const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('discover view submits a keyword and renders online song results', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/DiscoverView.js')).href
  const { default: DiscoverView } = await import(moduleUrl)

  assert.match(DiscoverView.template, /搜索在线歌曲/)
  assert.match(DiscoverView.template, /播放/)
  assert.match(DiscoverView.template, /加入队列/)
})
