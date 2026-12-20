# OpenRec

**An open-source, local-first alternative to Loom — with zero paywalls, zero time limits, and full local editing.**

OpenRec gives you the features video platforms lock behind paid plans: unlimited 1080p/60fps recording, instant MP4/WebM downloads, a local recording library, and a built-in trim/cut video editor — all running 100% locally in your Chrome browser.

## Features

- **1080p & 720p Studio Recorder (30 / 60 FPS)**
  - **Capture modes:** Screen + Webcam overlay, Screen only, or Camera only.
  - **Background-safe ticker:** Uses a Web Worker frame ticker so 1080p recording stays smooth even when the recorder tab is in the background.
  - **Webcam customization:** Circle bubble, Rounded, or Square shapes, live corner positioning, size slider (14%–35%), and mirror toggle (all adjustable live during recording).
  - **Audio mixer:** Microphone + system/tab audio mixing with noise suppression, live mic level meter, and mid-recording Mute/Unmute.
  - **3-second countdown** and **Speaker Notes / Teleprompter** panel.
- **Local Recording Library (IndexedDB)**
  - Automatic local saving with auto-generated video thumbnails.
  - Search by title, inline rename, instant playback modal, download, and delete.
- **Built-in Video Editor (No Paywall)**
  - Trim Start & End points, **Cut / Remove middle segments**, and adjust playback speed (`0.75x` – `2x`).
  - Non-destructive preview playback, frame snapshot PNG export, and 1080p re-encoded export (download or save a copy to Library).
- **Chapters & Floating Controls**
  - Add live timestamped chapters during recording or in the Editor, and copy formatted timestamps with one click.
  - **Floating Picture-in-Picture Controls** (`documentPictureInPicture`) for an always-on-top mini control bar while recording other tabs or apps.

## Tech Stack

- React 19 + TypeScript
- Vite + CRXJS (`@crxjs/vite-plugin`)
- Chrome Extension Manifest V3
- Web Canvas, Web Audio API, MediaRecorder, IndexedDB, Document Picture-in-Picture

## Getting Started (Load in Chrome)

1. Install dependencies and build the extension:

   ```bash
   cd chrome-extension
   npm install
   npm run build
   ```

2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select `chrome-extension/dist`.
5. Pin **OpenRec** to your toolbar and click it to start recording!

## Project Structure

```text
OpenRec/
├── chrome-extension/   # Manifest V3 Chrome extension (Popup, Studio, Library, Editor)
├── local-app/          # Reserved for future desktop companion
├── local-server/       # Reserved for future local sharing server
├── shared/             # Shared utilities
├── docs/               # Documentation
└── scripts/            # Helper scripts
```
