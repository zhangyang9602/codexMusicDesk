# Single File Metadata Parsing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make local library scanning parse one audio file's embedded metadata and duration before falling back to filename-derived values.

**Architecture:** Keep the first implementation inside `electron/main/library.js` to minimize churn while the scanner is still small. Add a narrow metadata normalization helper that wraps `music-metadata`, maps common tags into the existing track shape, and falls back safely when parsing fails or tags are missing.

**Tech Stack:** Electron main process, Node.js built-in test runner, `music-metadata`

---

### Task 1: Add a failing normalization test

**Files:**
- Modify: `tests/electron/main/library.test.js`
- Test: `tests/electron/main/library.test.js`

- [ ] **Step 1: Write the failing test**

```js
test('scanLibrary prefers embedded metadata and exposes duration', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-meta-'))
  const filePath = path.join(rootDir, 'Fallback Artist - Fallback Title.mp3')

  fs.writeFileSync(filePath, 'fake mp3 payload')

  const tracks = await scanLibrary(rootDir, {
    parseAudioMetadata: async () => ({
      common: {
        title: 'Embedded Title',
        artist: 'Embedded Artist',
        album: 'Embedded Album',
        albumartist: 'Embedded Album Artist',
        genre: ['Synthwave', 'Electronic'],
        year: 2024,
        track: { no: 7 },
        disk: { no: 2 },
        comment: ['Primary comment'],
        lyrics: ['Line one', 'Line two']
      },
      format: {
        duration: 245.5
      }
    })
  })

  assert.equal(tracks[0].title, 'Embedded Title')
  assert.equal(tracks[0].artist, 'Embedded Artist')
  assert.equal(tracks[0].album, 'Embedded Album')
  assert.equal(tracks[0].albumArtist, 'Embedded Album Artist')
  assert.deepEqual(tracks[0].genre, ['Synthwave', 'Electronic'])
  assert.equal(tracks[0].year, 2024)
  assert.equal(tracks[0].trackNumber, 7)
  assert.equal(tracks[0].discNumber, 2)
  assert.equal(tracks[0].comment, 'Primary comment')
  assert.equal(tracks[0].lyrics, 'Line one\nLine two')
  assert.equal(tracks[0].duration, 245.5)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/electron/main/library.test.js`
Expected: FAIL because `scanLibrary` ignores the parser option and does not return metadata fields such as `duration`.

- [ ] **Step 3: Add a fallback assertion in the same test file**

```js
test('scanLibrary falls back when embedded metadata is missing', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-library-fallback-'))
  const filePath = path.join(rootDir, 'Fallback Artist - Fallback Title.mp3')

  fs.writeFileSync(filePath, 'fake mp3 payload')

  const tracks = await scanLibrary(rootDir, {
    parseAudioMetadata: async () => ({
      common: {},
      format: {}
    })
  })

  assert.equal(tracks[0].title, 'Fallback Title')
  assert.equal(tracks[0].artist, 'Fallback Artist')
  assert.equal(tracks[0].album, path.basename(rootDir))
  assert.equal(tracks[0].duration, 0)
})
```

- [ ] **Step 4: Run test to verify it still fails for the intended reason**

Run: `npm test -- tests/electron/main/library.test.js`
Expected: FAIL on missing metadata mapping or missing `duration` field, not on test setup.

- [ ] **Step 5: Commit**

```bash
git add tests/electron/main/library.test.js docs/superpowers/plans/2026-05-08-single-file-metadata-parsing.md
git commit -m "test: add local metadata parsing coverage"
```

### Task 2: Implement metadata parsing in the scanner

**Files:**
- Modify: `electron/main/library.js`
- Test: `tests/electron/main/library.test.js`

- [ ] **Step 1: Write the minimal parser wrapper**

```js
const { parseFile } = require('music-metadata')

async function readMetadata(filePath, parseAudioMetadata) {
  try {
    return await parseAudioMetadata(filePath)
  } catch (_error) {
    return null
  }
}
```

- [ ] **Step 2: Normalize the returned metadata**

```js
function normalizeTrack(filePath, metadata) {
  const fallback = parseTrackName(path.basename(filePath))
  const common = metadata?.common ?? {}
  const format = metadata?.format ?? {}

  return {
    title: common.title?.trim() || fallback.title,
    artist: common.artist?.trim() || fallback.artist,
    album: common.album?.trim() || path.basename(path.dirname(filePath)),
    albumArtist: common.albumartist?.trim() || '',
    genre: Array.isArray(common.genre) ? common.genre.filter(Boolean) : [],
    year: Number.isInteger(common.year) ? common.year : null,
    trackNumber: Number.isInteger(common.track?.no) ? common.track.no : null,
    discNumber: Number.isInteger(common.disk?.no) ? common.disk.no : null,
    comment: Array.isArray(common.comment) ? common.comment.find(Boolean) || '' : '',
    lyrics: Array.isArray(common.lyrics) ? common.lyrics.filter(Boolean).join('\n') : '',
    duration: Number.isFinite(format.duration) ? format.duration : 0
  }
}
```

- [ ] **Step 3: Thread the parser through `scanLibrary`**

```js
async function scanLibrary(rootPath, options = {}) {
  const parseAudioMetadata = options.parseAudioMetadata || parseFile
  // ...
  const tracks = await Promise.all(
    audioFiles.map(async (filePath) => {
      const metadata = await readMetadata(filePath, parseAudioMetadata)
      const normalized = normalizeTrack(filePath, metadata)
      return {
        id: `local:${crypto.createHash('sha1').update(filePath).digest('hex')}`,
        source: 'local',
        extension: path.extname(filePath).toLowerCase(),
        path: filePath,
        ...normalized
      }
    })
  )
  return tracks
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- tests/electron/main/library.test.js`
Expected: PASS for all library tests.

- [ ] **Step 5: Commit**

```bash
git add electron/main/library.js tests/electron/main/library.test.js
git commit -m "feat: parse local metadata for scanned tracks"
```

### Task 3: Add the dependency and run final verification

**Files:**
- Modify: `package.json`
- Modify: `yarn.lock` or `package-lock.json` depending on installer output
- Test: `tests/electron/main/library.test.js`

- [ ] **Step 1: Install the dependency**

Run: `npm install music-metadata`
Expected: `package.json` gains a `music-metadata` dependency and the lockfile updates.

- [ ] **Step 2: Run focused verification**

Run: `npm test -- tests/electron/main/library.test.js`
Expected: PASS

- [ ] **Step 3: Run the full project test suite**

Run: `npm test`
Expected: PASS for `player.test.js` and `library.test.js`

- [ ] **Step 4: Commit**

```bash
git add package.json yarn.lock electron/main/library.js tests/electron/main/library.test.js docs/superpowers/plans/2026-05-08-single-file-metadata-parsing.md
git commit -m "feat: wire local metadata parsing"
```
