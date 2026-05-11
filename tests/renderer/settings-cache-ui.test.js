const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

test('settings view renders cache management controls', async () => {
  const moduleUrl = pathToFileURL(path.join(process.cwd(), 'src/renderer/views/SettingsView.js')).href
  const { default: SettingsView } = await import(moduleUrl)

  assert.match(SettingsView.template, /存储与缓存/)
  assert.match(SettingsView.template, /cacheGroups/)
  assert.match(SettingsView.template, /clearCacheGroup\(group.key\)/)
  assert.match(SettingsView.template, /clearAllCaches/)
  assert.match(SettingsView.template, /下载文件/)
})
