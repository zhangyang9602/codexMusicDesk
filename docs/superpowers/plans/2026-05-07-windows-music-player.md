# Windows Music Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Windows desktop music player with Electron + Vue 3 + JavaScript, supporting local playback, NetEase login/content, tray mode, hotkeys, and a mini player.

**Architecture:** Keep the app split into `main`, `preload`, `renderer`, and `services`. The main process owns system integration and playback IPC, the renderer owns UI and state, and service modules isolate NetEase and local media logic behind small interfaces.

**Tech Stack:** Electron, Vue 3, Vite, JavaScript, Pinia, Vue Router, Axios, better-sqlite3 or JSON store for local cache, Electron builder.

---

### Task 1: Bootstrap the project

**Files:**
- Create: `package.json`
- Create: `electron/main/index.js`
- Create: `electron/preload/index.js`
- Create: `src/renderer/main.js`
- Create: `src/renderer/App.vue`
- Create: `src/renderer/styles/app.css`
- Create: `.gitignore`
- Create: `vite.config.js`
- Create: `index.html`

- [ ] **Step 1: Add the app manifest and scripts**

```json
{
  "name": "codex-music-desk",
  "private": true,
  "main": "electron/main/index.js",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "electron:dev": "electron .",
    "lint": "eslint ."
  }
}
```

- [ ] **Step 2: Verify the repo starts from an empty state**

Run: `git status --short`
Expected: no tracked source files before bootstrap.

- [ ] **Step 3: Create the minimal shell files**

```js
// electron/main/index.js
const { app, BrowserWindow } = require('electron');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    webPreferences: {
      preload: require('path').join(__dirname, '../preload/index.js')
    }
  });
  win.loadURL('http://localhost:5173');
}

app.whenReady().then(createWindow);
```

- [ ] **Step 4: Run a smoke build**

Run: `npm run build`
Expected: Vite builds renderer assets successfully.

### Task 2: Add the application shell and navigation

**Files:**
- Create: `src/renderer/layouts/AppShell.vue`
- Create: `src/renderer/router/index.js`
- Create: `src/renderer/stores/ui.js`
- Modify: `src/renderer/App.vue`
- Modify: `src/renderer/main.js`

- [ ] **Step 1: Define the page routes**

```js
export const routes = [
  { path: '/', name: 'home' },
  { path: '/discover', name: 'discover' },
  { path: '/library', name: 'library' },
  { path: '/playback', name: 'playback' },
  { path: '/settings', name: 'settings' }
];
```

- [ ] **Step 2: Verify navigation mounts without runtime errors**

Run: `npm run dev`
Expected: the renderer opens with the shell and route placeholder views.

- [ ] **Step 3: Implement the main shell layout**

```vue
<template>
  <div class="shell">
    <aside class="nav"></aside>
    <main class="content"><router-view /></main>
    <section class="side-panel"></section>
  </div>
</template>
```

### Task 3: Implement playback core and IPC bridge

**Files:**
- Create: `electron/main/player.js`
- Create: `electron/main/ipc.js`
- Create: `src/renderer/services/playerApi.js`
- Create: `src/renderer/stores/player.js`
- Modify: `electron/preload/index.js`

- [ ] **Step 1: Expose a narrow player API from preload**

```js
contextBridge.exposeInMainWorld('api', {
  player: {
    play: () => ipcRenderer.invoke('player:play'),
    pause: () => ipcRenderer.invoke('player:pause'),
    next: () => ipcRenderer.invoke('player:next')
  }
});
```

- [ ] **Step 2: Verify IPC handlers round-trip**

Run: `npm run dev`
Expected: clicking a test button updates player state through IPC without exceptions.

- [ ] **Step 3: Add queue and transport state**

```js
export function createPlayerStore() {
  return {
    currentTrack: null,
    queue: [],
    isPlaying: false
  };
}
```

### Task 4: Add local music library support

**Files:**
- Create: `electron/main/library.js`
- Create: `src/renderer/services/libraryApi.js`
- Create: `src/renderer/views/LibraryView.vue`

- [ ] **Step 1: Scan a configured music folder**

```js
async function scanLibrary(rootPath) {
  return [{ id: 'local-1', title: 'Demo Track', path: rootPath }];
}
```

- [ ] **Step 2: Verify library results show in the renderer**

Run: `npm run dev`
Expected: the library page renders a track list from the IPC response.

### Task 5: Add NetEase auth and content adapters

**Files:**
- Create: `src/renderer/services/neteaseApi.js`
- Create: `src/renderer/stores/auth.js`
- Create: `src/renderer/views/HomeView.vue`
- Create: `src/renderer/views/DiscoverView.vue`
- Create: `src/renderer/views/CommentsView.vue`

- [ ] **Step 1: Keep NetEase behind a single adapter module**

```js
export function createNeteaseApi(http) {
  return {
    loginByQr() {},
    loginByAccount() {},
    fetchHome() {},
    fetchPlaylists() {},
    fetchLyrics() {},
    fetchComments() {}
  };
}
```

- [ ] **Step 2: Verify content pages can render mocked data**

Run: `npm run dev`
Expected: home and discover pages render cards using adapter-returned data.

### Task 6: Add tray, hotkeys, and mini player

**Files:**
- Create: `electron/main/tray.js`
- Create: `electron/main/shortcuts.js`
- Create: `src/renderer/views/MiniPlayerView.vue`
- Modify: `electron/main/index.js`

- [ ] **Step 1: Register tray actions and global shortcuts**

```js
globalShortcut.register('MediaPlayPause', () => togglePlayPause());
```

- [ ] **Step 2: Verify hide/show and media keys work**

Run: `npm run dev`
Expected: closing the window minimizes to tray and media keys control playback.

### Task 7: Add packaging and release checks

**Files:**
- Create: `electron-builder.yml`
- Create: `README.md`
- Create: `eslint.config.js`

- [ ] **Step 1: Define build output for Windows**

```yml
appId: com.codex.musicdesk
win:
  target: nsis
```

- [ ] **Step 2: Run the final verification commands**

Run: `npm run build`
Run: `npm run lint`
Expected: both commands pass before packaging.

