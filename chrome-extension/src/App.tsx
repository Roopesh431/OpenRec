
/// <reference types="chrome" />

import './App.css'

function App() {
  const openRecorder = () => {
    chrome.tabs.create({
      url: chrome.runtime.getURL('recorder.html'),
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
          LOCAL
        </span>
      </header>

      <section className="welcome">
        <p className="eyebrow">YOUR RECORDING SPACE</p>
        <h1>
          Capture your
          <br />
          best moments.
        </h1>
        <p className="subtitle">
          Record your screen, camera and microphone
          with control over your recordings.
        </p>
      </section>

      <section className="record-card">
        <div className="record-icon">◉</div>

        <div className="record-info">
          <h2>Screen recording</h2>
          <p>Capture a tab, window or entire screen.</p>
        </div>

        <span className="ready-label">READY</span>

        <button
          className="start-button"
          onClick={openRecorder}
        >
          Start
        </button>
      </section>

      <section className="settings">
        <h3>RECORDING OPTIONS</h3>

        <div className="option-row">
          <div className="option-icon">🎙</div>

          <div className="option-text">
            <strong>Microphone</strong>
            <span>Audio input selection coming next</span>
          </div>

          <span className="option-status">SETUP</span>
        </div>

        <div className="option-row">
          <div className="option-icon">📷</div>

          <div className="option-text">
            <strong>Camera</strong>
            <span>Webcam overlay support</span>
          </div>

          <span className="option-status">SETUP</span>
        </div>
      </section>

      <div className="next-step">
        <span className="next-icon">✦</span>

        <div>
          <strong>You're in control.</strong>
          <p>Your recordings will be stored locally.</p>
        </div>
      </div>

      <footer>
        <span>OpenRec · Local-first recording</span>
        <span>v1.0.0</span>
      </footer>
    </main>
  )
}

export default App
