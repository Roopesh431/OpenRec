import { createBackgroundTicker } from './canvasUtils'
import type { CutSegment } from './types'

export interface TimeRange {
  start: number
  end: number
}

export function computeKeptRanges(
  trimIn: number,
  trimOut: number,
  cuts: CutSegment[],
): TimeRange[] {
  if (trimOut <= trimIn) return []

  const sortedCuts = cuts
    .map(c => ({
      start: Math.max(trimIn, Math.min(trimOut, c.start)),
      end: Math.max(trimIn, Math.min(trimOut, c.end)),
    }))
    .filter(c => c.end > c.start + 0.05)
    .sort((a, b) => a.start - b.start)

  const merged: TimeRange[] = []
  for (const cut of sortedCuts) {
    const prev = merged[merged.length - 1]
    if (prev && cut.start <= prev.end) {
      prev.end = Math.max(prev.end, cut.end)
    } else {
      merged.push({ ...cut })
    }
  }

  const kept: TimeRange[] = []
  let cursor = trimIn
  for (const cut of merged) {
    if (cut.start > cursor + 0.02) {
      kept.push({ start: cursor, end: cut.start })
    }
    cursor = Math.max(cursor, cut.end)
  }
  if (trimOut > cursor + 0.02) {
    kept.push({ start: cursor, end: trimOut })
  }
  return kept
}

export interface ExportOptions {
  sourceBlob: Blob
  width: number
  height: number
  fps: number
  trimIn: number
  trimOut: number
  cuts: CutSegment[]
  playbackRate: number
  preferMp4: boolean
  onProgress: (percent: number) => void
  signal?: AbortSignal
}

function pickExportMime(preferMp4: boolean): string {
  const mp4 = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ]
  const webm = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ]
  const list = preferMp4 ? [...mp4, ...webm] : [...webm, ...mp4]
  for (const type of list) {
    if (MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

export async function exportEditedVideo(
  options: ExportOptions,
): Promise<{ blob: Blob; durationSeconds: number }> {
  const ranges = computeKeptRanges(
    options.trimIn,
    options.trimOut,
    options.cuts,
  )
  if (ranges.length === 0) {
    throw new Error('No video duration left to export after trim/cuts.')
  }

  const totalKept = ranges.reduce((s, r) => s + (r.end - r.start), 0)
  const expectedDuration = totalKept / options.playbackRate

  const url = URL.createObjectURL(options.sourceBlob)
  const video = document.createElement('video')
  video.src = url
  video.playsInline = true
  video.preload = 'auto'
  video.crossOrigin = 'anonymous'

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve()
    video.onerror = () => reject(new Error('Failed to load source video.'))
  })

  const canvas = document.createElement('canvas')
  canvas.width = options.width || video.videoWidth || 1920
  canvas.height = options.height || video.videoHeight || 1080

  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) {
    URL.revokeObjectURL(url)
    throw new Error('Could not initialize export canvas.')
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  const audioCtx = new AudioContext()
  const sourceNode = audioCtx.createMediaElementSource(video)
  const destination = audioCtx.createMediaStreamDestination()
  sourceNode.connect(destination)
  await audioCtx.resume()

  const canvasStream = canvas.captureStream(options.fps)
  const tracks: MediaStreamTrack[] = [
    ...canvasStream.getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]
  const outputStream = new MediaStream(tracks)
  const mimeType = pickExportMime(options.preferMp4)
  const bitrate =
    canvas.height >= 1080
      ? options.fps >= 60
        ? 10_000_000
        : 6_500_000
      : 3_500_000

  const recorder = new MediaRecorder(
    outputStream,
    mimeType
      ? {
          mimeType,
          videoBitsPerSecond: bitrate,
          audioBitsPerSecond: 192_000,
        }
      : undefined,
  )

  const chunks: Blob[] = []
  recorder.ondataavailable = e => {
    if (e.data.size > 0) chunks.push(e.data)
  }

  const stopTicker = createBackgroundTicker(options.fps, () => {
    if (video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    }
  })

  const seekTo = (time: number) =>
    new Promise<void>(resolve => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked)
        resolve()
      }
      video.addEventListener('seeked', onSeeked)
      video.currentTime = time
    })

  const cleanup = () => {
    stopTicker()
    video.pause()
    tracks.forEach(t => t.stop())
    void audioCtx.close()
    URL.revokeObjectURL(url)
  }

  try {
    recorder.start(500)
    recorder.pause()

    let processedBefore = 0
    for (const range of ranges) {
      if (options.signal?.aborted) {
        throw new Error('Export cancelled.')
      }

      await seekTo(range.start)
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      video.playbackRate = options.playbackRate

      if (recorder.state === 'paused') recorder.resume()
      await video.play()

      await new Promise<void>((resolve, reject) => {
        const check = window.setInterval(() => {
          if (options.signal?.aborted) {
            window.clearInterval(check)
            reject(new Error('Export cancelled.'))
            return
          }
          const elapsedInRange = Math.max(0, video.currentTime - range.start)
          const pct = Math.min(
            99,
            Math.round(((processedBefore + elapsedInRange) / totalKept) * 100),
          )
          options.onProgress(pct)

          if (video.currentTime >= range.end || video.ended) {
            window.clearInterval(check)
            video.pause()
            if (recorder.state === 'recording') recorder.pause()
            resolve()
          }
        }, 40)
      })

      processedBefore += range.end - range.start
    }

    const blob = await new Promise<Blob>(resolve => {
      recorder.onstop = () => {
        resolve(
          new Blob(chunks, { type: recorder.mimeType || 'video/webm' }),
        )
      }
      if (recorder.state !== 'inactive') {
        recorder.stop()
      } else {
        resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }))
      }
    })

    options.onProgress(100)
    return { blob, durationSeconds: Math.max(1, Math.round(expectedDuration)) }
  } finally {
    cleanup()
  }
}
