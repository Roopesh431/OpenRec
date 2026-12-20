/// <reference types="chrome" />

import { useEffect, useState } from 'react'
import { formatTime } from './lib/canvasUtils'
import { listRecordings } from './lib/storage'
import type { CaptureMode, RecordingMetadata } from './lib/types'
import './App.css'

function App() {
  const [recent, setRecent] = useState<RecordingMetadata[]>([])
  const [totalCount, setTotalCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    listRecordings()
      .then(items => {
        if (cancelled) return
        setTotalCount(items.length)
        setRecent(items.slice(0, 3))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const openRecorder = (mode: CaptureMode = 'screen-cam') => {
    chrome.tabs.create({
      url: `${chrome.runtime.getURL('recorder.html')}?mode=${mode}`,
    })
  }

  const openLibrary = () => {
    chrome.tabs.create({
      url: chrome.runtime.getURL('library.html'),
    })
  }

  const openEditor = (id: string) => {
    chrome.tabs.create({
      url: `${chrome.runtime.getURL('editor.html')}?id=${encodeURIComponent(id)}`,
    })
  }

  return (
    <main className="openrec">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">O</div>
          <span>OpenRec</span>
        </div>

        <span className="local-badge">
          <span className="status-dot" />
          100% LOCAL
        </span>
      </header>

      <section className="welcome">
        <p className="eyebrow">OPEN-SOURCE LOOM ALTERNATIVE</p>
        <h1>
          Record 1080p.
          <br />
          Edit &amp; own it.
        </h1>
        <p className="subtitle">
          Unlimited screen &amp; webcam recording, built-in trim/cut editor, and
          local downloads with zero paywalls.
        </p>
      </section>

      <section className="record-card">
        <div className="record-icon">◉</div>

        <div className="record-info">
          <h2>1080p Studio Recorder</h2>
          <p>Screen + Cam, Screen only, or Camera only · 30/60 FPS</p>
        </div>

        <button className="start-button" onClick={() => openRecorder('screen-cam')}>
          Start
        </button>
      </section>

      <section className="preset-grid">
        <button onClick={() => openRecorder('screen-cam')}>
          <strong>Screen + Cam</strong>
          <span>Loom bubble</span>
        </button>
        <button onClick={() => openRecorder('screen-only')}>
          <strong>Screen Only</strong>
          <span>Tab or desktop</span>
        </button>
        <button onClick={() => openRecorder('cam-only')}>
          <strong>Camera Only</strong>
          <span>Full-frame</span>
        </button>
      </section>

      <section className="settings">
        <div className="section-head">
          <h3>RECENT RECORDINGS ({totalCount})</h3>
          <button className="link-button" onClick={openLibrary}>
            Open Library →
          </button>
        </div>

        {recent.length === 0 ? (
          <div className="option-row">
            <div className="option-icon">🎬</div>
            <div className="option-text">
              <strong>No recordings yet</strong>
              <span>Finished videos auto-save locally in IndexedDB</span>
            </div>
            <span className="option-status">READY</span>
          </div>
        ) : (
          recent.map(item => (
            <button
              key={item.id}
              className="recent-row"
              onClick={() => openEditor(item.id)}
              title="Open in Video Editor"
            >
              <div className="option-icon">▶</div>
              <div className="option-text">
                <strong>{item.title}</strong>
                <span>
                  {item.height}p · {item.fps}fps ·{' '}
                  {formatTime(item.durationSeconds)}
                </span>
              </div>
              <span className="option-status">EDIT</span>
            </button>
          ))
        )}
      </section>

      <footer>
        <span>OpenRec · Zero paywalls</span>
        <span>v1.1.0</span>
      </footer>
    </main>
  )
}

export default App
