import { useEffect, useMemo, useState } from 'react'
import { formatBytes, formatTime } from '../lib/canvasUtils'
import {
  deleteRecording,
  getRecording,
  listRecordings,
  updateRecordingMeta,
} from '../lib/storage'
import type { RecordingMetadata } from '../lib/types'
import './Library.css'

function Library() {
  const [recordings, setRecordings] = useState<RecordingMetadata[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [activeVideoUrl, setActiveVideoUrl] = useState('')
  const [activeMeta, setActiveMeta] = useState<RecordingMetadata | null>(null)

  useEffect(() => {
    let cancelled = false
    listRecordings()
      .then(items => {
        if (!cancelled) setRecordings(items)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => {
      if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl)
    }
  }, [activeVideoUrl])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return recordings
    return recordings.filter(item => item.title.toLowerCase().includes(q))
  }, [recordings, search])

  const totalSize = useMemo(
    () => recordings.reduce((sum, item) => sum + item.sizeBytes, 0),
    [recordings],
  )

  const openRecorder = () => {
    window.location.href = chrome.runtime.getURL('recorder.html')
  }

  const openEditor = (id: string) => {
    window.location.href = `${chrome.runtime.getURL('editor.html')}?id=${encodeURIComponent(id)}`
  }

  const playRecording = async (item: RecordingMetadata) => {
    const full = await getRecording(item.id)
    if (!full) return
    if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl)
    setActiveVideoUrl(URL.createObjectURL(full.blob))
    setActiveMeta(item)
  }

  const closePlayer = () => {
    if (activeVideoUrl) URL.revokeObjectURL(activeVideoUrl)
    setActiveVideoUrl('')
    setActiveMeta(null)
  }

  const downloadItem = async (item: RecordingMetadata) => {
    const full = await getRecording(item.id)
    if (!full) return
    const ext = full.mimeType.includes('mp4') ? 'mp4' : 'webm'
    const safeName = item.title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'OpenRec'
    const url = URL.createObjectURL(full.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${safeName}.${ext}`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const startRename = (item: RecordingMetadata) => {
    setEditingId(item.id)
    setDraftTitle(item.title)
  }

  const saveRename = async (id: string) => {
    const trimmed = draftTitle.trim()
    if (trimmed) {
      await updateRecordingMeta(id, { title: trimmed })
      setRecordings(prev =>
        prev.map(item => (item.id === id ? { ...item, title: trimmed } : item)),
      )
    }
    setEditingId(null)
  }

  const handleDelete = async (id: string) => {
    await deleteRecording(id)
    setRecordings(prev => prev.filter(item => item.id !== id))
    if (activeMeta?.id === id) closePlayer()
  }

  return (
    <main className="library">
      <header className="library-header">
        <div className="brand">
          <span className="brand-icon">O</span>
          <span>OpenRec Library</span>
        </div>

        <div className="header-actions">
          <span className="storage-pill">
            {recordings.length} videos · {formatBytes(totalSize)} local
          </span>
          <button className="primary-button" onClick={openRecorder}>
            + New recording
          </button>
        </div>
      </header>

      <section className="library-toolbar">
        <input
          type="search"
          placeholder="Search recordings by title..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </section>

      {loading ? (
        <div className="empty-state">Loading your local recordings...</div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h2>{recordings.length === 0 ? 'No recordings yet' : 'No matches found'}</h2>
          <p>
            {recordings.length === 0
              ? 'Record your screen or webcam in 1080p — everything is saved locally with zero limits.'
              : 'Try a different search query.'}
          </p>
          {recordings.length === 0 && (
            <button className="primary-button" onClick={openRecorder}>
              ● Start your first recording
            </button>
          )}
        </div>
      ) : (
        <section className="recordings-grid">
          {filtered.map(item => {
            const isMp4 = item.mimeType.includes('mp4')
            return (
              <article key={item.id} className="recording-card">
                <button
                  className="thumb-button"
                  onClick={() => void playRecording(item)}
                  title="Play recording"
                >
                  {item.thumbnailDataUrl ? (
                    <img src={item.thumbnailDataUrl} alt={item.title} />
                  ) : (
                    <div className="thumb-placeholder">▶</div>
                  )}
                  <span className="duration-badge">
                    {formatTime(item.durationSeconds)}
                  </span>
                </button>

                <div className="card-body">
                  {editingId === item.id ? (
                    <div className="rename-row">
                      <input
                        value={draftTitle}
                        onChange={e => setDraftTitle(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') void saveRename(item.id)
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                        autoFocus
                      />
                      <button
                        className="mini-btn"
                        onClick={() => void saveRename(item.id)}
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <h3
                      className="card-title"
                      onClick={() => startRename(item)}
                      title="Click to rename"
                    >
                      {item.title}
                    </h3>
                  )}

                  <div className="card-meta">
                    <span>
                      {item.height}p · {item.fps}fps
                    </span>
                    <span>{isMp4 ? 'MP4' : 'WebM'}</span>
                    <span>{formatBytes(item.sizeBytes)}</span>
                  </div>
                  <p className="card-date">
                    {new Date(item.createdAt).toLocaleString()}
                  </p>

                  <div className="card-actions">
                    <button
                      className="secondary-button"
                      onClick={() => void playRecording(item)}
                    >
                      ▶ Play
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => openEditor(item.id)}
                    >
                      ✂ Edit
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => void downloadItem(item)}
                    >
                      ↓ Save
                    </button>
                    <button
                      className="danger-button"
                      onClick={() => void handleDelete(item.id)}
                      title="Delete recording"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </section>
      )}

      {activeMeta && activeVideoUrl && (
        <div className="player-modal" onClick={closePlayer}>
          <div className="player-dialog" onClick={e => e.stopPropagation()}>
            <div className="player-header">
              <h2>{activeMeta.title}</h2>
              <button className="secondary-button" onClick={closePlayer}>
                Close
              </button>
            </div>
            <video src={activeVideoUrl} controls autoPlay playsInline />
            <div className="player-footer">
              <span>
                {activeMeta.width}×{activeMeta.height} · {activeMeta.fps}fps ·{' '}
                {formatBytes(activeMeta.sizeBytes)}
              </span>
              <div className="card-actions">
                <button
                  className="secondary-button"
                  onClick={() => openEditor(activeMeta.id)}
                >
                  ✂ Open in Editor
                </button>
                <button
                  className="primary-button"
                  onClick={() => void downloadItem(activeMeta)}
                >
                  ↓ Download
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

export default Library
