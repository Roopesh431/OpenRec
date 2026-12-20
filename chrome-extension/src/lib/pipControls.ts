import { formatTime } from './canvasUtils'

export interface PipCallbacks {
  onPauseToggle: () => void
  onMuteToggle: () => void
  onAddChapter: () => void
  onStop: () => void
}

export interface PipHandle {
  update: (state: {
    seconds: number
    paused: boolean
    muted: boolean
    micEnabled: boolean
    chapterCount: number
  }) => void
  close: () => void
}

interface DocumentPiP {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>
}

export function isDocumentPipSupported(): boolean {
  return 'documentPictureInPicture' in window
}

export async function openFloatingControls(
  callbacks: PipCallbacks,
): Promise<PipHandle | null> {
  const docPip = (window as unknown as { documentPictureInPicture?: DocumentPiP })
    .documentPictureInPicture
  if (!docPip) return null

  const pipWin = await docPip.requestWindow({ width: 340, height: 150 })
  const doc = pipWin.document
  doc.title = 'OpenRec Controls'

  doc.head.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 14px;
        background: #101114;
        color: #f5f5f5;
        font-family: Arial, sans-serif;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .top {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .badge {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 700;
        color: #ff7b7b;
      }
      .timer {
        font-size: 20px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .row {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      button {
        flex: 1;
        padding: 8px 10px;
        border: 0;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        background: #2b2c36;
        color: #fff;
      }
      button.stop {
        background: #c74747;
      }
      button.chapter {
        background: #332757;
        color: #d6c8ff;
      }
    </style>
  `

  doc.body.innerHTML = `
    <div class="top">
      <span class="badge" id="status-badge">● REC</span>
      <span class="timer" id="pip-timer">00:00</span>
    </div>
    <div class="row">
      <button id="btn-pause">Ⅱ Pause</button>
      <button id="btn-mute">🎙 Mute</button>
      <button id="btn-chapter" class="chapter">+ Chapter</button>
      <button id="btn-stop" class="stop">■ Stop</button>
    </div>
  `

  const badgeEl = doc.getElementById('status-badge')
  const timerEl = doc.getElementById('pip-timer')
  const pauseBtn = doc.getElementById('btn-pause') as HTMLButtonElement | null
  const muteBtn = doc.getElementById('btn-mute') as HTMLButtonElement | null
  const chapterBtn = doc.getElementById('btn-chapter') as HTMLButtonElement | null
  const stopBtn = doc.getElementById('btn-stop') as HTMLButtonElement | null

  pauseBtn?.addEventListener('click', () => callbacks.onPauseToggle())
  muteBtn?.addEventListener('click', () => callbacks.onMuteToggle())
  chapterBtn?.addEventListener('click', () => callbacks.onAddChapter())
  stopBtn?.addEventListener('click', () => callbacks.onStop())

  return {
    update(state) {
      if (pipWin.closed) return
      if (timerEl) timerEl.textContent = formatTime(state.seconds)
      if (badgeEl) {
        badgeEl.textContent = state.paused ? 'Ⅱ PAUSED' : '● REC'
        badgeEl.style.color = state.paused ? '#f0c05a' : '#ff7b7b'
      }
      if (pauseBtn) {
        pauseBtn.textContent = state.paused ? '▶ Resume' : 'Ⅱ Pause'
      }
      if (muteBtn) {
        muteBtn.style.display = state.micEnabled ? 'inline-block' : 'none'
        muteBtn.textContent = state.muted ? '🔇 Unmute' : '🎙 Mute'
      }
      if (chapterBtn) {
        chapterBtn.textContent = `+ Chapter (${state.chapterCount})`
      }
    },
    close() {
      if (!pipWin.closed) pipWin.close()
    },
  }
}
