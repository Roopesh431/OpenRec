import { useEffect, useMemo, useRef, useState } from 'react'
import { formatBytes, formatTime } from '../lib/canvasUtils'
import {
  captureThumbnailFromBlob,
  getRecording,
  saveRecording,
  updateRecordingMeta,
} from '../lib/storage'
import type { ChapterMark, CutSegment, RecordingRecord } from '../lib/types'
import { computeKeptRanges, exportEditedVideo } from '../lib/videoExport'
import './Editor.css'

const SPEEDS = [0.75, 1, 1.25, 1.5, 2]

function Editor() {
  const [record, setRecord] = useState<RecordingRecord | null>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)

  const [trimIn, setTrimIn] = useState(0)
  const [trimOut, setTrimOut] = useState(0)
  const [cuts, setCuts] = useState<CutSegment[]>([])
  const [chapters, setChapters] = useState<ChapterMark[]>([])
  const [chapterLabel, setChapterLabel] = useState('')
  const [pendingCutStart, setPendingCutStart] = useState<number | null>(null)
  const [title, setTitle] = useState('')

  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [preferMp4, setPreferMp4] = useState(true)

  const videoRef = useRef<HTMLVideoElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = params.get('id')

    let cancelled = false
    let objectUrl = ''

    const load = id
      ? getRecording(id)
      : Promise.reject(new Error('No recording ID provided.'))

    load
      .then(rec => {
        if (cancelled) return
        if (!rec) {
          setError('Recording not found in local library.')
          return
        }
        objectUrl = URL.createObjectURL(rec.blob)
        setRecord(rec)
        setTitle(rec.title)
        setChapters(rec.chapters ?? [])
        setVideoUrl(objectUrl)
        if (rec.durationSeconds > 0) {
          setDuration(rec.durationSeconds)
          setTrimOut(rec.durationSeconds)
        }
      })
      .catch(err => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Failed to load recording.',
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [])

  const keptRanges = useMemo(
    () => computeKeptRanges(trimIn, trimOut, cuts),
    [trimIn, trimOut, cuts],
  )

  const editedDuration = useMemo(() => {
    const total = keptRanges.reduce((s, r) => s + (r.end - r.start), 0)
    return total / playbackRate
  }, [keptRanges, playbackRate])

  const handleLoadedMetadata = () => {
    const video = videoRef.current
    if (!video) return

    if (Number.isFinite(video.duration) && video.duration > 0) {
      setDuration(video.duration)
      setTrimOut(video.duration)
    } else if (record?.durationSeconds) {
      // Chrome MediaRecorder WebM blobs sometimes report Infinity duration
      video.currentTime = 1e7
      const onSeek = () => {
        video.removeEventListener('seeked', onSeek)
        const resolved =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : record.durationSeconds
        setDuration(resolved)
        setTrimOut(resolved)
        video.currentTime = 0
      }
      video.addEventListener('seeked', onSeek)
    }
  }

  const handleTimeUpdate = () => {
    const video = videoRef.current
    if (!video) return
    const t = video.currentTime
    setCurrentTime(t)

    if (!playing) return

    if (t >= trimOut - 0.03) {
      video.pause()
      setPlaying(false)
      return
    }

    const activeCut = cuts.find(c => t >= c.start && t < c.end - 0.03)
    if (activeCut) {
      video.currentTime = Math.min(trimOut, activeCut.end)
    }
  }

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return

    if (playing) {
      video.pause()
      setPlaying(false)
      return
    }

    if (video.currentTime < trimIn || video.currentTime >= trimOut - 0.05) {
      video.currentTime = trimIn
    }
    video.playbackRate = playbackRate
    void video.play()
    setPlaying(true)
  }

  const changeSpeed = (speed: number) => {
    setPlaybackRate(speed)
    if (videoRef.current) {
      videoRef.current.playbackRate = speed
    }
  }

  const seekTo = (t: number) => {
    const clamped = Math.max(0, Math.min(duration, t))
    setCurrentTime(clamped)
    if (videoRef.current) {
      videoRef.current.currentTime = clamped
    }
  }

  const markCutPoint = () => {
    if (pendingCutStart === null) {
      setPendingCutStart(currentTime)
      setNotice(
        `Cut start marked at ${formatTime(currentTime)}. Move playhead and click "Finish Cut".`,
      )
      return
    }

    const start = Math.min(pendingCutStart, currentTime)
    const end = Math.max(pendingCutStart, currentTime)
    setPendingCutStart(null)
    setNotice('')

    if (end - start < 0.2) {
      setError('Cut segment must be at least 0.2 seconds.')
      return
    }

    setError('')
    setCuts(prev => [
      ...prev,
      { id: crypto.randomUUID(), start, end },
    ])
  }

  const removeCut = (id: string) => {
    setCuts(prev => prev.filter(c => c.id !== id))
  }

  const captureFramePng = () => {
    const video = videoRef.current
    if (!video || video.readyState < 2) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1920
    canvas.height = video.videoHeight || 1080
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = `${title || 'OpenRec'}-frame-${Math.round(currentTime)}s.png`
    link.click()
  }

  const saveTitle = async () => {
    if (!record || !title.trim()) return
    await updateRecordingMeta(record.id, { title: title.trim() })
    setNotice('Title saved.')
  }

  const addChapterAtPlayhead = async () => {
    if (!record) return
    const next: ChapterMark[] = [
      ...chapters,
      {
        id: crypto.randomUUID(),
        timeSeconds: Math.floor(currentTime),
        label: chapterLabel.trim() || `Chapter ${chapters.length + 1}`,
      },
    ].sort((a, b) => a.timeSeconds - b.timeSeconds)
    setChapters(next)
    setChapterLabel('')
    await updateRecordingMeta(record.id, { chapters: next })
  }

  const removeChapter = async (id: string) => {
    if (!record) return
    const next = chapters.filter(c => c.id !== id)
    setChapters(next)
    await updateRecordingMeta(record.id, { chapters: next })
  }

  const copyChaptersText = async () => {
    const text = chapters
      .map(c => `${formatTime(c.timeSeconds)} ${c.label}`)
      .join('\n')
    await navigator.clipboard.writeText(text)
    setNotice('Chapters copied to clipboard!')
  }

  const runExport = async (mode: 'download' | 'library') => {
    if (!record) return
    setError('')
    setNotice('')
    setExporting(true)
    setExportProgress(0)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      if (playing && videoRef.current) {
        videoRef.current.pause()
        setPlaying(false)
      }

      const { blob, durationSeconds } = await exportEditedVideo({
        sourceBlob: record.blob,
        width: record.width,
        height: record.height,
        fps: record.fps || 30,
        trimIn,
        trimOut,
        cuts,
        playbackRate,
        preferMp4,
        onProgress: setExportProgress,
        signal: controller.signal,
      })

      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'

      if (mode === 'download') {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${(title || 'OpenRec').replace(/[^a-z0-9-_]+/gi, '-')}-edited.${ext}`
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setNotice(`Exported ${formatBytes(blob.size)} (${ext.toUpperCase()})!`)
      } else {
        const thumb = await captureThumbnailFromBlob(blob)
        await saveRecording({
          id: crypto.randomUUID(),
          title: `${title || record.title} (Edited)`,
          createdAt: Date.now(),
          durationSeconds,
          width: record.width,
          height: record.height,
          fps: record.fps,
          mimeType: blob.type || 'video/webm',
          sizeBytes: blob.size,
          blob,
          thumbnailDataUrl: thumb,
          chapters: record.chapters,
        })
        setNotice('Edited copy saved to your Library!')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.')
    } finally {
      setExporting(false)
      abortRef.current = null
    }
  }

  const openLibrary = () => {
    window.location.href = chrome.runtime.getURL('library.html')
  }

  if (loading) {
    return <main className="editor-shell">Loading video editor...</main>
  }

  if (!record) {
    return (
      <main className="editor-shell">
        <p className="error-banner">{error || 'Recording unavailable.'}</p>
        <button className="secondary-btn" onClick={openLibrary}>
          ← Back to Library
        </button>
      </main>
    )
  }

  return (
    <main className="editor">
      <header className="editor-header">
        <div className="brand">
          <span className="brand-icon">O</span>
          <span>OpenRec Editor</span>
        </div>

        <div className="title-edit">
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            aria-label="Recording title"
          />
          <button className="secondary-btn" onClick={() => void saveTitle()}>
            Rename
          </button>
        </div>

        <button className="secondary-btn" onClick={openLibrary}>
          ← Library
        </button>
      </header>

      <section className="editor-stage">
        <video
          ref={videoRef}
          src={videoUrl}
          playsInline
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={handleTimeUpdate}
          onEnded={() => setPlaying(false)}
          onClick={togglePlay}
        />

        <div className="transport-bar">
          <button className="primary-btn" onClick={togglePlay}>
            {playing ? 'Ⅱ Pause' : '▶ Play Preview'}
          </button>

          <span className="time-readout">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          <div className="speed-group">
            {SPEEDS.map(s => (
              <button
                key={s}
                className={playbackRate === s ? 'selected' : ''}
                onClick={() => changeSpeed(s)}
              >
                {s}x
              </button>
            ))}
          </div>

          <button className="secondary-btn" onClick={captureFramePng}>
            📷 Snapshot PNG
          </button>
        </div>

        <div className="timeline-panel">
          <div className="timeline-track">
            <div
              className="trim-window"
              style={{
                left: `${duration ? (trimIn / duration) * 100 : 0}%`,
                width: `${duration ? ((trimOut - trimIn) / duration) * 100 : 100}%`,
              }}
            />
            {cuts.map(cut => (
              <div
                key={cut.id}
                className="cut-overlay"
                style={{
                  left: `${duration ? (cut.start / duration) * 100 : 0}%`,
                  width: `${duration ? ((cut.end - cut.start) / duration) * 100 : 0}%`,
                }}
                title={`Cut: ${formatTime(cut.start)} – ${formatTime(cut.end)}`}
              />
            ))}
            <div
              className="playhead"
              style={{
                left: `${duration ? (currentTime / duration) * 100 : 0}%`,
              }}
            />
          </div>

          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.05}
            value={currentTime}
            onChange={e => seekTo(Number(e.target.value))}
            className="scrubber"
            aria-label="Timeline scrubber"
          />

          <div className="trim-controls">
            <label>
              Trim Start: {formatTime(trimIn)}
              <input
                type="range"
                min={0}
                max={Math.max(0, trimOut - 0.2)}
                step={0.1}
                value={trimIn}
                onChange={e => setTrimIn(Number(e.target.value))}
              />
            </label>

            <label>
              Trim End: {formatTime(trimOut)}
              <input
                type="range"
                min={Math.min(duration, trimIn + 0.2)}
                max={duration || 1}
                step={0.1}
                value={trimOut}
                onChange={e => setTrimOut(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="cut-toolbar">
            <button
              className="secondary-btn"
              onClick={() => setTrimIn(Math.min(currentTime, trimOut - 0.2))}
            >
              Set Start Here
            </button>
            <button
              className="secondary-btn"
              onClick={() => setTrimOut(Math.max(currentTime, trimIn + 0.2))}
            >
              Set End Here
            </button>
            <button
              className={pendingCutStart !== null ? 'danger-btn' : 'secondary-btn'}
              onClick={markCutPoint}
            >
              {pendingCutStart !== null
                ? `✂ Finish Cut (from ${formatTime(pendingCutStart)})`
                : '✂ Mark Cut Start'}
            </button>
          </div>

          {cuts.length > 0 && (
            <div className="cuts-list">
              <span>Removed segments:</span>
              {cuts.map(cut => (
                <button
                  key={cut.id}
                  className="cut-chip"
                  onClick={() => removeCut(cut.id)}
                  title="Click to restore this segment"
                >
                  {formatTime(cut.start)}–{formatTime(cut.end)} ✕
                </button>
              ))}
            </div>
          )}

          <div className="chapters-editor">
            <div className="chapters-head">
              <strong>Chapters ({chapters.length})</strong>
              <div className="chapters-input-row">
                <input
                  type="text"
                  placeholder="Chapter label at playhead..."
                  value={chapterLabel}
                  onChange={e => setChapterLabel(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void addChapterAtPlayhead()
                  }}
                />
                <button
                  className="secondary-btn"
                  onClick={() => void addChapterAtPlayhead()}
                >
                  + Add at {formatTime(currentTime)}
                </button>
                {chapters.length > 0 && (
                  <button
                    className="secondary-btn"
                    onClick={() => void copyChaptersText()}
                  >
                    Copy Timestamps
                  </button>
                )}
              </div>
            </div>
            {chapters.length > 0 && (
              <div className="cuts-list">
                {chapters.map(ch => (
                  <span key={ch.id} className="chapter-chip">
                    <button
                      className="chapter-jump"
                      onClick={() => seekTo(ch.timeSeconds)}
                    >
                      {formatTime(ch.timeSeconds)} {ch.label}
                    </button>
                    <button
                      className="chapter-del"
                      onClick={() => void removeChapter(ch.id)}
                      title="Remove chapter"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {error && <p className="error-banner">{error}</p>}
        {notice && <p className="notice-banner">{notice}</p>}

        <div className="export-bar">
          <div className="export-summary">
            <strong>Final output: {formatTime(editedDuration)}</strong>
            <span>
              {record.width}×{record.height} · {playbackRate}x speed
            </span>
            <label className="mp4-toggle">
              <input
                type="checkbox"
                checked={preferMp4}
                onChange={e => setPreferMp4(e.target.checked)}
                disabled={exporting}
              />
              Prefer MP4
            </label>
          </div>

          <div className="export-actions">
            {exporting ? (
              <>
                <div className="progress-wrap">
                  <div
                    className="progress-fill"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
                <span className="progress-text">{exportProgress}%</span>
                <button
                  className="danger-btn"
                  onClick={() => abortRef.current?.abort()}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  className="secondary-btn"
                  onClick={() => void runExport('library')}
                >
                  Save Copy to Library
                </button>
                <button
                  className="primary-btn"
                  onClick={() => void runExport('download')}
                >
                  ↓ Export &amp; Download
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}

export default Editor
