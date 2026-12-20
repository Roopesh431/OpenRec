import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CAMERA_FILTERS,
  createBackgroundTicker,
  drawCameraOverlay,
  drawContainedVideo,
  formatBytes,
  formatTime,
  getCameraFilterCss,
} from '../lib/canvasUtils'
import {
  isDocumentPipSupported,
  openFloatingControls,
  type PipHandle,
} from '../lib/pipControls'
import { captureThumbnailFromBlob, saveRecording } from '../lib/storage'
import type {
  CameraFilter,
  CameraPosition,
  CameraShape,
  CaptureMode,
  ChapterMark,
  Format,
  Fps,
  Quality,
  RecordingStatus,
} from '../lib/types'
import './Recorder.css'

const MIME_TYPES: Record<Format, string[]> = {
  mp4: [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ],
  webm: [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ],
}

function chooseMimeType(format: Format): string {
  const preferred = MIME_TYPES[format]
  const fallback = MIME_TYPES[format === 'mp4' ? 'webm' : 'mp4']

  for (const type of [...preferred, ...fallback]) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

function getBitrate(quality: Quality, fps: Fps): number {
  if (quality === '1080p') {
    return fps === 60 ? 10_000_000 : 6_500_000
  }
  return fps === 60 ? 5_000_000 : 3_500_000
}

const PREFS_KEY = 'openrec:prefs'

interface SavedPrefs {
  quality?: Quality
  fps?: Fps
  format?: Format
  cameraShape?: CameraShape
  cameraPosition?: CameraPosition
  cameraSize?: number
  mirrorCamera?: boolean
  cameraFilter?: CameraFilter
  cameraBrightness?: number
  countdownEnabled?: boolean
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    return raw ? (JSON.parse(raw) as SavedPrefs) : {}
  } catch {
    return {}
  }
}

function getInitialMode(): CaptureMode {
  const mode = new URLSearchParams(window.location.search).get('mode')
  if (mode === 'screen-only' || mode === 'cam-only') return mode
  return 'screen-cam'
}

function Recorder() {
  const initialPrefs = loadPrefs()
  const [status, setStatus] = useState<RecordingStatus>('idle')
  const [captureMode, setCaptureMode] = useState<CaptureMode>(getInitialMode)
  const [quality, setQuality] = useState<Quality>(
    initialPrefs.quality ?? '1080p',
  )
  const [fps, setFps] = useState<Fps>(initialPrefs.fps ?? 30)
  const [format, setFormat] = useState<Format>(initialPrefs.format ?? 'mp4')
  const [countdownEnabled, setCountdownEnabled] = useState(
    initialPrefs.countdownEnabled ?? true,
  )
  const [countdownValue, setCountdownValue] = useState(3)

  const [micEnabled, setMicEnabled] = useState(true)
  const [micMuted, setMicMuted] = useState(false)
  const [micLevel, setMicLevel] = useState(0)
  const [systemAudioEnabled, setSystemAudioEnabled] = useState(true)
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([])
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [micId, setMicId] = useState('')
  const [cameraId, setCameraId] = useState('')

  const [cameraPosition, setCameraPosition] = useState<CameraPosition>(
    initialPrefs.cameraPosition ?? 'bottom-right',
  )
  const [cameraShape, setCameraShape] = useState<CameraShape>(
    initialPrefs.cameraShape ?? 'circle',
  )
  const [cameraSize, setCameraSize] = useState(initialPrefs.cameraSize ?? 20)
  const [mirrorCamera, setMirrorCamera] = useState(
    initialPrefs.mirrorCamera ?? true,
  )
  const [cameraFilter, setCameraFilter] = useState<CameraFilter>(
    initialPrefs.cameraFilter ?? 'studio-glow',
  )
  const [cameraBrightness, setCameraBrightness] = useState(
    initialPrefs.cameraBrightness ?? 100,
  )
  const [cameraPreview, setCameraPreview] = useState(false)

  const [seconds, setSeconds] = useState(0)
  const [chapters, setChapters] = useState<ChapterMark[]>([])
  const [chapterInput, setChapterInput] = useState('')
  const [showNotes, setShowNotes] = useState(false)
  const [speakerNotes, setSpeakerNotes] = useState('')
  const [downloadUrl, setDownloadUrl] = useState('')
  const [savedRecordId, setSavedRecordId] = useState('')
  const [fileSize, setFileSize] = useState(0)
  const [actualFormat, setActualFormat] = useState('')
  const [sourceType, setSourceType] = useState('')
  const [audioInfo, setAudioInfo] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const cameraPreviewRef = useRef<HTMLVideoElement>(null)
  const screenRef = useRef<MediaStream | null>(null)
  const micRef = useRef<MediaStream | null>(null)
  const cameraRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const micGainRef = useRef<GainNode | null>(null)
  const stopTickerRef = useRef<(() => void) | null>(null)
  const timerRef = useRef<number | null>(null)
  const meterRafRef = useRef<number | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const downloadUrlRef = useRef('')
  const pipRef = useRef<PipHandle | null>(null)

  // Live refs so overlay changes take effect mid-recording
  const secondsRef = useRef(0)
  const chaptersRef = useRef<ChapterMark[]>([])
  const cameraPositionRef = useRef(cameraPosition)

  useEffect(() => {
    secondsRef.current = seconds
  }, [seconds])

  useEffect(() => {
    chaptersRef.current = chapters
  }, [chapters])

  useEffect(() => {
    pipRef.current?.update({
      seconds,
      paused: status === 'paused',
      muted: micMuted,
      micEnabled,
      chapterCount: chapters.length,
    })
  }, [seconds, status, micMuted, micEnabled, chapters.length])
  const cameraShapeRef = useRef(cameraShape)
  const cameraSizeRef = useRef(cameraSize)
  const mirrorCameraRef = useRef(mirrorCamera)
  const cameraFilterCss = getCameraFilterCss(cameraFilter, cameraBrightness)
  const cameraFilterCssRef = useRef(cameraFilterCss)

  useEffect(() => {
    cameraFilterCssRef.current = cameraFilterCss
  }, [cameraFilterCss])

  useEffect(() => {
    try {
      const next: SavedPrefs = {
        quality,
        fps,
        format,
        cameraShape,
        cameraPosition,
        cameraSize,
        mirrorCamera,
        cameraFilter,
        cameraBrightness,
        countdownEnabled,
      }
      localStorage.setItem(PREFS_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors
    }
  }, [
    quality,
    fps,
    format,
    cameraShape,
    cameraPosition,
    cameraSize,
    mirrorCamera,
    cameraFilter,
    cameraBrightness,
    countdownEnabled,
  ])

  useEffect(() => {
    cameraPositionRef.current = cameraPosition
  }, [cameraPosition])

  useEffect(() => {
    cameraShapeRef.current = cameraShape
  }, [cameraShape])

  useEffect(() => {
    cameraSizeRef.current = cameraSize
  }, [cameraSize])

  useEffect(() => {
    mirrorCameraRef.current = mirrorCamera
  }, [mirrorCamera])

  useEffect(() => {
    if (cameraPreviewRef.current && cameraRef.current) {
      cameraPreviewRef.current.srcObject = cameraRef.current
      void cameraPreviewRef.current.play().catch(() => {})
    }
  }, [cameraPreview, cameraId])

  const cameraActiveInMode = captureMode !== 'screen-only'
  const screenActiveInMode = captureMode !== 'cam-only'

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const startTimer = useCallback(() => {
    stopTimer()
    timerRef.current = window.setInterval(() => {
      setSeconds(value => value + 1)
    }, 1000)
  }, [stopTimer])

  const stopTracks = useCallback((stream: MediaStream | null) => {
    stream?.getTracks().forEach(track => track.stop())
  }, [])

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current)
      meterRafRef.current = null
    }
    setMicLevel(0)
  }, [])

  const cleanupRecording = useCallback(() => {
    stopTimer()
    stopMeter()

    if (stopTickerRef.current) {
      stopTickerRef.current()
      stopTickerRef.current = null
    }

    pipRef.current?.close()
    pipRef.current = null

    stopTracks(screenRef.current)
    stopTracks(micRef.current)
    stopTracks(cameraRef.current)

    screenRef.current = null
    micRef.current = null
    cameraRef.current = null
    micGainRef.current = null
    setCameraPreview(false)

    if (audioContextRef.current) {
      void audioContextRef.current.close()
      audioContextRef.current = null
    }
  }, [stopMeter, stopTimer, stopTracks])

  useEffect(() => {
    return () => {
      cleanupRecording()
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current)
      }
    }
  }, [cleanupRecording])

  const loadDevices = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const mics = devices.filter(device => device.kind === 'audioinput')
      const cams = devices.filter(device => device.kind === 'videoinput')

      setMicrophones(mics)
      setCameras(cams)

      setMicId(prev => prev || mics[0]?.deviceId || '')
      setCameraId(prev => prev || cams[0]?.deviceId || '')
    } catch {
      setNotice('Could not list recording devices.')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    navigator.mediaDevices
      .enumerateDevices()
      .then(devices => {
        if (cancelled) return
        const mics = devices.filter(device => device.kind === 'audioinput')
        const cams = devices.filter(device => device.kind === 'videoinput')
        setMicrophones(mics)
        setCameras(cams)
        setMicId(prev => prev || mics[0]?.deviceId || '')
        setCameraId(prev => prev || cams[0]?.deviceId || '')
      })
      .catch(() => {
        if (!cancelled) setNotice('Could not list recording devices.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const startCameraPreview = async () => {
    try {
      setError('')
      stopTracks(cameraRef.current)

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: cameraId ? { exact: cameraId } : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      })

      cameraRef.current = stream
      setCameraPreview(true)

      if (cameraPreviewRef.current) {
        cameraPreviewRef.current.srcObject = stream
        await cameraPreviewRef.current.play()
      }

      await loadDevices()
    } catch (err) {
      setError(
        err instanceof Error
          ? `Camera preview failed: ${err.message}`
          : 'Camera preview failed.',
      )
    }
  }

  const stopCameraPreview = () => {
    if (status !== 'idle') return
    stopTracks(cameraRef.current)
    cameraRef.current = null
    setCameraPreview(false)
  }

  const toggleMicMute = () => {
    const nextMuted = !micMuted
    setMicMuted(nextMuted)
    if (micGainRef.current) {
      micGainRef.current.gain.value = nextMuted ? 0 : 1
    }
    micRef.current?.getAudioTracks().forEach(track => {
      track.enabled = !nextMuted
    })
  }

  const runCountdown = async (): Promise<void> => {
    if (!countdownEnabled) return
    setStatus('countdown')
    for (let i = 3; i >= 1; i -= 1) {
      setCountdownValue(i)
      await new Promise(resolve => window.setTimeout(resolve, 1000))
    }
  }

  const startRecording = async () => {
    try {
      setError('')
      setNotice('')
      setAudioInfo('')
      setSeconds(0)
      setChapters([])
      setFileSize(0)
      setMicMuted(false)
      chunksRef.current = []

      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current)
        downloadUrlRef.current = ''
        setDownloadUrl('')
      }

      const width = quality === '1080p' ? 1920 : 1280
      const height = quality === '1080p' ? 1080 : 720

      let screenStream: MediaStream | null = null
      let screenTrack: MediaStreamTrack | null = null

      if (screenActiveInMode) {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: width },
            height: { ideal: height },
            frameRate: { ideal: fps },
          },
          audio: systemAudioEnabled,
        })
        screenRef.current = screenStream
        screenTrack = screenStream.getVideoTracks()[0] ?? null
        if (!screenTrack) {
          throw new Error('No screen video track was provided.')
        }

        const settings = screenTrack.getSettings()
        const displaySurface = settings.displaySurface || 'unknown'
        setSourceType(displaySurface)

        if (displaySurface === 'browser') {
          setNotice(
            'Sharing a browser tab. Select Entire Screen in Chrome’s picker for full desktop capture.',
          )
        } else if (displaySurface === 'window') {
          setNotice('Sharing an application window.')
        } else if (displaySurface === 'monitor') {
          setNotice('Entire display capture active.')
        }
      } else {
        setSourceType('camera-only')
      }

      if (cameraActiveInMode && !cameraRef.current) {
        try {
          cameraRef.current = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: cameraId ? { exact: cameraId } : undefined,
              width: { ideal: captureMode === 'cam-only' ? width : 1280 },
              height: { ideal: captureMode === 'cam-only' ? height : 720 },
              frameRate: { ideal: fps },
            },
            audio: false,
          })
        } catch {
          if (captureMode === 'cam-only') {
            throw new Error('Camera permission is required for Camera-only mode.')
          }
          setNotice('Camera unavailable. Recording screen without webcam.')
        }
      }

      if (micEnabled) {
        try {
          micRef.current = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: micId ? { exact: micId } : undefined,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          })
        } catch {
          setNotice(prev =>
            `${prev ? `${prev} ` : ''}Microphone unavailable.`,
          )
        }
      }

      await loadDevices()

      // Countdown after permissions are granted so user can switch windows cleanly
      await runCountdown()

      const screenVideo = document.createElement('video')
      screenVideo.muted = true
      screenVideo.playsInline = true
      if (screenStream) {
        screenVideo.srcObject = screenStream
        await screenVideo.play()
      }

      const cameraVideo = document.createElement('video')
      cameraVideo.muted = true
      cameraVideo.playsInline = true
      if (cameraRef.current) {
        cameraVideo.srcObject = cameraRef.current
        await cameraVideo.play()
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height

      const context = canvas.getContext('2d', {
        alpha: false,
        desynchronized: true,
      })
      if (!context) throw new Error('Could not initialize recording canvas.')

      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'

      const drawFrame = () => {
        if (recorderRef.current?.state === 'paused') return

        if (captureMode === 'cam-only') {
          drawContainedVideo(
            context,
            cameraVideo,
            width,
            height,
            mirrorCameraRef.current,
            cameraFilterCssRef.current,
          )
          return
        }

        drawContainedVideo(context, screenVideo, width, height, false)

        if (captureMode === 'screen-cam' && cameraRef.current) {
          drawCameraOverlay(context, cameraVideo, width, height, {
            position: cameraPositionRef.current,
            sizePercent: cameraSizeRef.current,
            shape: cameraShapeRef.current,
            mirror: mirrorCameraRef.current,
            filterCss: cameraFilterCssRef.current,
          })
        }
      }

      drawFrame()
      stopTickerRef.current = createBackgroundTicker(fps, drawFrame)

      const canvasStream = canvas.captureStream(fps)
      const outputTracks: MediaStreamTrack[] = [
        ...canvasStream.getVideoTracks(),
      ]

      // Audio mixer with GainNodes + live mic VU meter
      const audioContext = new AudioContext()
      audioContextRef.current = audioContext
      const destination = audioContext.createMediaStreamDestination()

      let micDetected = false
      let systemDetected = false

      if (systemAudioEnabled && screenStream) {
        const sysTracks = screenStream
          .getAudioTracks()
          .filter(t => t.readyState === 'live')
        if (sysTracks.length > 0) {
          const sysSource = audioContext.createMediaStreamSource(
            new MediaStream(sysTracks),
          )
          const sysGain = audioContext.createGain()
          sysGain.gain.value = 1
          sysSource.connect(sysGain).connect(destination)
          systemDetected = true
        }
      }

      if (micEnabled && micRef.current) {
        const micTracks = micRef.current
          .getAudioTracks()
          .filter(t => t.readyState === 'live')
        if (micTracks.length > 0) {
          const micSource = audioContext.createMediaStreamSource(
            new MediaStream(micTracks),
          )
          const micGain = audioContext.createGain()
          micGain.gain.value = 1
          micGainRef.current = micGain

          const analyser = audioContext.createAnalyser()
          analyser.fftSize = 256
          const dataArray = new Uint8Array(analyser.frequencyBinCount)

          micSource.connect(micGain).connect(destination)
          micGain.connect(analyser)
          micDetected = true

          const updateMeter = () => {
            if (!audioContextRef.current) return
            analyser.getByteFrequencyData(dataArray)
            let sum = 0
            for (let i = 0; i < dataArray.length; i += 1) {
              sum += dataArray[i]
            }
            const avg = sum / dataArray.length
            setMicLevel(Math.min(100, Math.round((avg / 128) * 100)))
            meterRafRef.current = requestAnimationFrame(updateMeter)
          }
          updateMeter()
        }
      }

      await audioContext.resume()

      if (destination.stream.getAudioTracks().length > 0) {
        outputTracks.push(...destination.stream.getAudioTracks())
      }

      setAudioInfo(
        `Mic: ${micDetected ? 'active' : 'off'} · System audio: ${
          systemDetected ? 'active' : 'off'
        }`,
      )

      const outputStream = new MediaStream(outputTracks)
      const mimeType = chooseMimeType(format)

      const recorder = new MediaRecorder(
        outputStream,
        mimeType
          ? {
              mimeType,
              videoBitsPerSecond: getBitrate(quality, fps),
              audioBitsPerSecond: 192_000,
            }
          : undefined,
      )
      recorderRef.current = recorder

      const isMp4 = recorder.mimeType.includes('mp4')
      setActualFormat(isMp4 ? 'MP4' : 'WebM')

      if (format === 'mp4' && !isMp4) {
        setNotice(
          'MP4 hardware/MSE muxing is unavailable in this Chrome build. High-quality WebM is active.',
        )
      }

      recorder.ondataavailable = event => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }

      recorder.onstop = () => {
        stopTimer()
        if (stopTickerRef.current) {
          stopTickerRef.current()
          stopTickerRef.current = null
        }

        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'video/webm',
        })

        if (blob.size > 0) {
          const url = URL.createObjectURL(blob)
          downloadUrlRef.current = url
          setDownloadUrl(url)
          setFileSize(blob.size)
          setStatus('finished')

          const id = crypto.randomUUID()
          const now = new Date()
          const title = `Recording ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          void captureThumbnailFromBlob(blob)
            .then(thumbnailDataUrl =>
              saveRecording({
                id,
                title,
                createdAt: now.getTime(),
                durationSeconds: secondsRef.current,
                width,
                height,
                fps,
                mimeType: blob.type || 'video/webm',
                sizeBytes: blob.size,
                blob,
                thumbnailDataUrl,
                chapters: chaptersRef.current,
              }),
            )
            .then(() => {
              setSavedRecordId(id)
            })
            .catch(() => {
              setNotice('Could not save recording to local library.')
            })
        } else {
          setError('No recording data was produced.')
          setStatus('idle')
        }

        cleanupRecording()
      }

      if (screenTrack) {
        screenTrack.addEventListener(
          'ended',
          () => {
            if (recorder.state !== 'inactive') recorder.stop()
          },
          { once: true },
        )
      }

      recorder.start(1000)
      setStatus('recording')
      startTimer()
    } catch (err) {
      cleanupRecording()
      setStatus('idle')
      setError(
        err instanceof Error ? err.message : 'Unable to start recording.',
      )
    }
  }

  const pauseRecording = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.pause()
      stopTimer()
      setStatus('paused')
    }
  }

  const resumeRecording = () => {
    if (recorderRef.current?.state === 'paused') {
      recorderRef.current.resume()
      startTimer()
      setStatus('recording')
    }
  }

  const stopRecording = () => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
    } else {
      cleanupRecording()
      setStatus('idle')
    }
  }

  const downloadRecording = () => {
    if (!downloadUrl) return
    const extension = actualFormat === 'MP4' ? 'mp4' : 'webm'
    const link = document.createElement('a')
    link.href = downloadUrl
    link.download = `OpenRec-${quality}-${fps}fps-${new Date()
      .toISOString()
      .replace(/[:.]/g, '-')}.${extension}`
    link.click()
  }

  const resetRecording = () => {
    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current)
      downloadUrlRef.current = ''
    }
    setDownloadUrl('')
    setSavedRecordId('')
    setChapters([])
    setChapterInput('')
    setFileSize(0)
    setSeconds(0)
    setStatus('idle')
    setError('')
    setNotice('')
    setAudioInfo('')
  }

  const addChapter = (customLabel?: string) => {
    const label =
      (customLabel ?? chapterInput).trim() ||
      `Chapter ${chaptersRef.current.length + 1}`
    setChapters(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        timeSeconds: secondsRef.current,
        label,
      },
    ])
    if (!customLabel) setChapterInput('')
  }

  const launchFloatingControls = async () => {
    try {
      pipRef.current?.close()
      const handle = await openFloatingControls({
        onPauseToggle: () => {
          if (recorderRef.current?.state === 'recording') pauseRecording()
          else if (recorderRef.current?.state === 'paused') resumeRecording()
        },
        onMuteToggle: toggleMicMute,
        onAddChapter: () => addChapter(),
        onStop: stopRecording,
      })
      if (handle) {
        pipRef.current = handle
        handle.update({
          seconds: secondsRef.current,
          paused: status === 'paused',
          muted: micMuted,
          micEnabled,
          chapterCount: chaptersRef.current.length,
        })
      }
    } catch {
      setNotice('Could not open floating PiP controls.')
    }
  }

  const openLibrary = () => {
    window.location.href = chrome.runtime.getURL('library.html')
  }

  const openEditor = () => {
    if (!savedRecordId) return
    window.location.href = `${chrome.runtime.getURL('editor.html')}?id=${encodeURIComponent(savedRecordId)}`
  }

  const positionOptions: { value: CameraPosition; label: string }[] = [
    { value: 'top-left', label: 'Top left' },
    { value: 'top-right', label: 'Top right' },
    { value: 'bottom-left', label: 'Bottom left' },
    { value: 'bottom-right', label: 'Bottom right' },
  ]

  const shapeOptions: { value: CameraShape; label: string }[] = [
    { value: 'circle', label: 'Circle bubble' },
    { value: 'rounded', label: 'Rounded' },
    { value: 'square', label: 'Square' },
  ]

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || (status !== 'recording' && status !== 'paused')) return
      const key = e.key.toLowerCase()
      if (key === 'p') {
        e.preventDefault()
        if (recorderRef.current?.state === 'recording') {
          recorderRef.current.pause()
          stopTimer()
          setStatus('paused')
        } else if (recorderRef.current?.state === 'paused') {
          recorderRef.current.resume()
          startTimer()
          setStatus('recording')
        }
      } else if (key === 'm' && micEnabled) {
        e.preventDefault()
        const nextMuted = !micMuted
        setMicMuted(nextMuted)
        if (micGainRef.current) micGainRef.current.gain.value = nextMuted ? 0 : 1
        micRef.current?.getAudioTracks().forEach(t => {
          t.enabled = !nextMuted
        })
      } else if (key === 'c') {
        e.preventDefault()
        setChapters(prev => [
          ...prev,
          {
            id: crypto.randomUUID(),
            timeSeconds: secondsRef.current,
            label: `Chapter ${prev.length + 1}`,
          },
        ])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [status, micEnabled, micMuted, stopTimer, startTimer])

  const isIdle = status === 'idle'
  const isLive = status === 'recording' || status === 'paused'

  return (
    <main className="recorder">
      <header className="recorder-header">
        <div className="brand">
          <span className="brand-icon">O</span>
          <span>OpenRec</span>
        </div>
        <div className="header-right">
          <span className="local-label">100% LOCAL · NO PAYWALLS</span>
          <button className="secondary-button header-btn" onClick={openLibrary}>
            Library
          </button>
        </div>
      </header>

      <section className="recorder-content">
        <p className="eyebrow">RECORDING STUDIO</p>
        <h1>Capture in 1080p, edit &amp; own your video.</h1>
        <p className="description">
          Record your screen, webcam, and audio locally with zero time limits
          or watermarks.
        </p>

        <section className="settings-panel">
          <h2>Capture mode</h2>
          <div className="setting-buttons mode-grid">
            <button
              className={captureMode === 'screen-cam' ? 'selected' : ''}
              onClick={() => setCaptureMode('screen-cam')}
              disabled={!isIdle}
            >
              Screen + Cam
              <small>Loom-style overlay</small>
            </button>
            <button
              className={captureMode === 'screen-only' ? 'selected' : ''}
              onClick={() => setCaptureMode('screen-only')}
              disabled={!isIdle}
            >
              Screen only
              <small>Pure desktop or tab</small>
            </button>
            <button
              className={captureMode === 'cam-only' ? 'selected' : ''}
              onClick={() => setCaptureMode('cam-only')}
              disabled={!isIdle}
            >
              Camera only
              <small>Full-frame webcam</small>
            </button>
          </div>

          <h2>Video quality &amp; frame rate</h2>
          <div className="setting-buttons">
            <button
              className={quality === '720p' ? 'selected' : ''}
              onClick={() => setQuality('720p')}
              disabled={!isIdle}
            >
              720p HD
              <small>1280 × 720</small>
            </button>
            <button
              className={quality === '1080p' ? 'selected' : ''}
              onClick={() => setQuality('1080p')}
              disabled={!isIdle}
            >
              1080p Full HD
              <small>1920 × 1080 crisp</small>
            </button>
            <button
              className={fps === 30 ? 'selected' : ''}
              onClick={() => setFps(30)}
              disabled={!isIdle}
            >
              30 FPS
              <small>Balanced size</small>
            </button>
            <button
              className={fps === 60 ? 'selected' : ''}
              onClick={() => setFps(60)}
              disabled={!isIdle}
            >
              60 FPS
              <small>Ultra smooth</small>
            </button>
          </div>

          <h2>Output format</h2>
          <div className="setting-buttons">
            <button
              className={format === 'mp4' ? 'selected' : ''}
              onClick={() => setFormat('mp4')}
              disabled={!isIdle}
            >
              MP4 preferred
              <small>H.264 / WebM fallback</small>
            </button>
            <button
              className={format === 'webm' ? 'selected' : ''}
              onClick={() => setFormat('webm')}
              disabled={!isIdle}
            >
              WebM
              <small>VP9 / Opus native</small>
            </button>
          </div>

          <label className="toggle-row">
            <span>
              <strong>3-second countdown</strong>
              <small>Gives you time to switch to your target window.</small>
            </span>
            <input
              type="checkbox"
              checked={countdownEnabled}
              onChange={event => setCountdownEnabled(event.target.checked)}
              disabled={!isIdle}
            />
          </label>

          <label className="toggle-row">
            <span>
              <strong>Speaker notes / Teleprompter</strong>
              <small>Keep talking points handy while recording</small>
            </span>
            <input
              type="checkbox"
              checked={showNotes}
              onChange={event => setShowNotes(event.target.checked)}
            />
          </label>

          {showNotes && (
            <textarea
              className="notes-box"
              rows={4}
              placeholder="Write your talking points or script here..."
              value={speakerNotes}
              onChange={e => setSpeakerNotes(e.target.value)}
            />
          )}

          <h2>Microphone</h2>
          <label className="toggle-row">
            <span>
              <strong>Record microphone</strong>
              <small>Capture your voice with noise suppression</small>
            </span>
            <input
              type="checkbox"
              checked={micEnabled}
              onChange={event => setMicEnabled(event.target.checked)}
              disabled={!isIdle}
            />
          </label>

          {micEnabled && (
            <select
              value={micId}
              onChange={event => setMicId(event.target.value)}
              disabled={!isIdle}
            >
              {microphones.map(device => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || 'Microphone'}
                </option>
              ))}
            </select>
          )}

          {screenActiveInMode && (
            <>
              <h2>System audio</h2>
              <label className="toggle-row">
                <span>
                  <strong>Capture system / tab audio</strong>
                  <small>
                    Enable &ldquo;Share audio&rdquo; in Chrome&rsquo;s picker.
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={systemAudioEnabled}
                  onChange={event =>
                    setSystemAudioEnabled(event.target.checked)
                  }
                  disabled={!isIdle}
                />
              </label>
            </>
          )}

          {cameraActiveInMode && (
            <>
              <h2>Camera</h2>
              <select
                value={cameraId}
                onChange={event => setCameraId(event.target.value)}
                disabled={!isIdle}
              >
                {cameras.map(device => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || 'Camera'}
                  </option>
                ))}
              </select>

              <div className="camera-preview">
                <video
                  ref={cameraPreviewRef}
                  autoPlay
                  muted
                  playsInline
                  className={mirrorCamera ? 'mirrored' : ''}
                  style={{ filter: cameraFilterCss }}
                />
                {!cameraPreview && <span>Camera preview is off</span>}
              </div>

              <div className="camera-actions">
                {!cameraPreview ? (
                  <button
                    className="secondary-button"
                    onClick={startCameraPreview}
                    disabled={!isIdle}
                  >
                    Enable camera preview
                  </button>
                ) : (
                  <button
                    className="secondary-button"
                    onClick={stopCameraPreview}
                    disabled={!isIdle}
                  >
                    Turn camera preview off
                  </button>
                )}
              </div>

              <label className="toggle-row">
                <span>
                  <strong>Mirror webcam</strong>
                  <small>Flip camera horizontally (can toggle live)</small>
                </span>
                <input
                  type="checkbox"
                  checked={mirrorCamera}
                  onChange={event => setMirrorCamera(event.target.checked)}
                />
              </label>

              <h3>Camera filter (GPU live)</h3>
              <div className="setting-buttons mode-grid">
                {CAMERA_FILTERS.map(f => (
                  <button
                    key={f.id}
                    className={cameraFilter === f.id ? 'selected' : ''}
                    onClick={() => setCameraFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <label className="size-control">
                Exposure boost: {cameraBrightness}%
                <input
                  type="range"
                  min="85"
                  max="130"
                  value={cameraBrightness}
                  onChange={event =>
                    setCameraBrightness(Number(event.target.value))
                  }
                />
              </label>

              {captureMode === 'screen-cam' && (
                <>
                  <h3>Camera shape</h3>
                  <div className="setting-buttons mode-grid">
                    {shapeOptions.map(option => (
                      <button
                        key={option.value}
                        className={
                          cameraShape === option.value ? 'selected' : ''
                        }
                        onClick={() => setCameraShape(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>

                  <h3>Camera position (live adjustable)</h3>
                  <div className="position-grid">
                    {positionOptions.map(option => (
                      <button
                        key={option.value}
                        className={
                          cameraPosition === option.value ? 'selected' : ''
                        }
                        onClick={() => setCameraPosition(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>

                  <label className="size-control">
                    Camera size: {cameraSize}%
                    <input
                      type="range"
                      min="14"
                      max="35"
                      value={cameraSize}
                      onChange={event =>
                        setCameraSize(Number(event.target.value))
                      }
                    />
                  </label>
                </>
              )}
            </>
          )}
        </section>

        <div className="preview-panel">
          {status === 'countdown' ? (
            <div className="countdown-display">{countdownValue}</div>
          ) : status === 'finished' && downloadUrl ? (
            <div className="finished-preview">
              <video src={downloadUrl} controls playsInline />
              <div className="recording-meta">
                <span>{actualFormat}</span>
                <span>
                  {quality} · {fps} FPS
                </span>
                <span>{formatTime(seconds)}</span>
                <span>{formatBytes(fileSize)}</span>
              </div>
            </div>
          ) : (
            <>
              <div className={`preview-symbol ${isLive ? 'live-pulse' : ''}`}>
                ◉
              </div>
              <h2>
                {status === 'recording'
                  ? 'Recording in progress'
                  : status === 'paused'
                    ? 'Recording paused'
                    : 'Ready to capture'}
              </h2>
              <p>
                {isLive
                  ? 'Switch to any tab or app — background ticker keeps 1080p smooth.'
                  : 'Choose Start recording to open Chrome’s source picker.'}
              </p>
              <div className="timer">{formatTime(seconds)}</div>
              {isLive && micEnabled && (
                <div className="mic-meter" aria-label="Microphone level">
                  <div
                    className="mic-meter-fill"
                    style={{ width: `${micMuted ? 0 : micLevel}%` }}
                  />
                </div>
              )}
              {sourceType && <p className="meta-line">Source: {sourceType}</p>}
              {audioInfo && <p className="meta-line">{audioInfo}</p>}

              {isLive && (
                <div className="chapter-bar">
                  <input
                    type="text"
                    placeholder="Chapter title (optional)..."
                    value={chapterInput}
                    onChange={e => setChapterInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') addChapter()
                    }}
                  />
                  <button
                    className="secondary-button"
                    onClick={() => addChapter()}
                  >
                    + Add Chapter
                  </button>
                </div>
              )}

              {chapters.length > 0 && (
                <div className="chapters-preview">
                  {chapters.map(ch => (
                    <span key={ch.id} className="chapter-pill">
                      {formatTime(ch.timeSeconds)} {ch.label}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {error && <p className="error-message">{error}</p>}
        {notice && <p className="notice-message">{notice}</p>}

        <div className="controls">
          {status === 'idle' && (
            <button className="primary-button" onClick={startRecording}>
              ● Start recording
            </button>
          )}

          {status === 'recording' && (
            <>
              {isDocumentPipSupported() && (
                <button
                  className="secondary-button"
                  onClick={() => void launchFloatingControls()}
                >
                  ⧉ Floating Controls
                </button>
              )}
              {micEnabled && (
                <button className="secondary-button" onClick={toggleMicMute}>
                  {micMuted ? '🔇 Unmute Mic' : '🎙 Mute Mic'}
                </button>
              )}
              <button className="secondary-button" onClick={pauseRecording}>
                Ⅱ Pause
              </button>
              <button className="stop-button" onClick={stopRecording}>
                ■ Stop recording
              </button>
            </>
          )}

          {status === 'paused' && (
            <>
              <button className="primary-button" onClick={resumeRecording}>
                ▶ Resume
              </button>
              <button className="stop-button" onClick={stopRecording}>
                ■ Stop recording
              </button>
            </>
          )}

          {status === 'finished' && (
            <>
              <button className="primary-button" onClick={downloadRecording}>
                ↓ Download {actualFormat}
              </button>
              {savedRecordId && (
                <button className="secondary-button" onClick={openEditor}>
                  ✂ Trim &amp; Edit
                </button>
              )}
              <button className="secondary-button" onClick={openLibrary}>
                {savedRecordId ? '✓ Open Library' : 'Open Library'}
              </button>
              <button className="secondary-button" onClick={resetRecording}>
                New recording
              </button>
            </>
          )}
        </div>
      </section>

      <footer className="recorder-footer">
        OpenRec · Local-first recording · Zero paywalls
      </footer>
    </main>
  )
}

export default Recorder
