# OpenRec

**An open-source, local-first alternative to Loom — with zero paywalls, zero time limits, and full local editing.**

OpenRec gives you the features video platforms lock behind paid plans: unlimited 1080p/60fps recording, instant MP4/WebM downloads, GPU camera beauty filters, a local recording library, and a built-in trim/cut video editor — all running 100% locally in your Chrome browser.

## Features

- [x] **1080p & 720p Studio Recorder (30 / 60 FPS)**
  - **Capture modes:** Screen + Webcam overlay, Screen only, or Camera only.
  - **Background-safe ticker:** Uses a Web Worker frame ticker so 1080p recording stays smooth even when the recorder tab is in the background.
  - **Webcam customization:** Circle bubble, Rounded, or Square shapes, live corner positioning, size slider (14%–35%), and mirror toggle (all adjustable live during recording).
  - **GPU Camera Beauty Filters & Exposure Boost:** Hardware-accelerated `Natural`, `Studio Glow`, `Soft Beauty`, `Warm Golden`, `Crisp Pro`, and `B&W Noir` presets + `85%–130%` brightness slider.
  - **Audio mixer:** Microphone + system/tab audio mixing with noise suppression, live mic level meter, and mid-recording Mute/Unmute.
  - **Keyboard shortcuts:** `Alt+P` (Pause/Resume), `Alt+M` (Mute/Unmute Mic), `Alt+C` (Add Chapter).
  - **3-second countdown** and **Speaker Notes / Teleprompter** panel.
- [x] **Local Recording Library (IndexedDB)**
  - Automatic local saving with auto-generated video thumbnails.
  - Search by title, inline rename, instant playback modal, download, and delete.
- [x] **Built-in Video Editor (No Paywall)**
  - Trim Start & End points, **Cut / Remove middle segments**, and adjust playback speed (`0.75x` – `2x`).
  - Non-destructive preview playback, frame snapshot PNG export, and 1080p re-encoded export (download or save a copy to Library).
- [x] **Chapters & Floating Controls**
  - Add live timestamped chapters during recording or in the Editor, and copy formatted timestamps with one click.
  - **Floating Picture-in-Picture Controls** (`documentPictureInPicture`) for an always-on-top mini control bar while recording other tabs or apps.
- [x] **Installable Chrome Extension Package (Manifest V3)**
  - Full 16/32/48/128px PNG icon set, `npm run pack` zip bundler, and automated GitHub Actions release builds.

## Tech Stack

- React 19 + TypeScript
- Vite + CRXJS (`@crxjs/vite-plugin`)
- Chrome Extension Manifest V3
- Web Canvas, Web Audio API, MediaRecorder, IndexedDB, Document Picture-in-Picture

## Install in Chrome

### Option 1: Download & Add Ready-to-Install Extension (No Build Needed)

1. Download **`openrec-chrome-extension.zip`** from the [Releases](https://github.com/Roopesh431/OpenRec/releases) page (or latest [Actions](https://github.com/Roopesh431/OpenRec/actions) build artifact).
2. Unzip the downloaded file into a folder.
3. Open `chrome://extensions` in Google Chrome and toggle **Developer mode** ON (top-right).
4. Click **Load unpacked** and select the unzipped folder.
5. Pin **OpenRec** to your Chrome toolbar and click it to start recording!

### Option 2: Build & Pack from Source

```bash
cd chrome-extension
npm install
npm run pack
```

This builds `chrome-extension/dist/` and creates `release/openrec-chrome-extension-v1.1.0.zip`. Load `chrome-extension/dist` via **Load unpacked** in `chrome://extensions`.

## Project Structure

```text
OpenRec/
├── chrome-extension/   # Manifest V3 Chrome extension (Popup, Studio, Library, Editor)
├── scripts/            # Icon generator and extension zip packager
├── .github/workflows/  # Automated CI build & release zip packaging
├── local-app/          # Reserved for future desktop companion
├── local-server/       # Reserved for future local sharing server
├── shared/             # Shared utilities
└── docs/               # Documentation
```
