import type { CameraFilter, CameraPosition, CameraShape } from './types'

export const CAMERA_FILTERS: {
  id: CameraFilter
  label: string
  css: string
}[] = [
  { id: 'none', label: 'Natural', css: '' },
  {
    id: 'studio-glow',
    label: 'Studio Glow',
    css: 'brightness(1.08) contrast(1.05) saturate(1.14)',
  },
  {
    id: 'soft-beauty',
    label: 'Soft Beauty',
    css: 'brightness(1.1) contrast(0.96) saturate(1.08) blur(0.4px)',
  },
  {
    id: 'warm-golden',
    label: 'Warm Golden',
    css: 'brightness(1.06) contrast(1.04) saturate(1.18) sepia(0.14)',
  },
  {
    id: 'crisp-pro',
    label: 'Crisp Pro',
    css: 'brightness(1.04) contrast(1.14) saturate(1.08)',
  },
  {
    id: 'bw-noir',
    label: 'B&W Noir',
    css: 'grayscale(1) contrast(1.2) brightness(1.05)',
  },
]

export function getCameraFilterCss(
  filter: CameraFilter,
  brightnessPercent = 100,
): string {
  const preset = CAMERA_FILTERS.find(f => f.id === filter)?.css ?? ''
  const extra =
    brightnessPercent !== 100
      ? `brightness(${(brightnessPercent / 100).toFixed(2)})`
      : ''
  const combined = `${preset} ${extra}`.trim()
  return combined || 'none'
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const secs = safe % 60

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}`
  }

  return `${minutes.toString().padStart(2, '0')}:${secs
    .toString()
    .padStart(2, '0')}`
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  )
  const value = bytes / Math.pow(1024, idx)
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

export function drawContainedVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasWidth: number,
  canvasHeight: number,
  mirror = false,
  filterCss = 'none',
): void {
  ctx.fillStyle = '#0b0c10'
  ctx.fillRect(0, 0, canvasWidth, canvasHeight)

  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return

  const scale = Math.min(
    canvasWidth / video.videoWidth,
    canvasHeight / video.videoHeight,
  )
  const drawW = video.videoWidth * scale
  const drawH = video.videoHeight * scale
  const dx = (canvasWidth - drawW) / 2
  const dy = (canvasHeight - drawH) / 2

  ctx.save()
  if (filterCss !== 'none') {
    ctx.filter = filterCss
  }
  if (mirror) {
    ctx.translate(canvasWidth, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, dx, dy, drawW, drawH)
  ctx.restore()
}

export interface CameraOverlayOptions {
  position: CameraPosition
  sizePercent: number
  shape: CameraShape
  mirror: boolean
  filterCss?: string
}

export function drawCameraOverlay(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasWidth: number,
  canvasHeight: number,
  options: CameraOverlayOptions,
): void {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return

  const overlayW = Math.round((canvasWidth * options.sizePercent) / 100)
  const overlayH =
    options.shape === 'circle' || options.shape === 'square'
      ? overlayW
      : Math.round((overlayW * 9) / 16)

  const margin = Math.round(canvasWidth * 0.025)
  const x = options.position.endsWith('right')
    ? canvasWidth - overlayW - margin
    : margin
  const y = options.position.startsWith('bottom')
    ? canvasHeight - overlayH - margin
    : margin

  // Cover-crop source video so face isn't squished in circle/square shapes
  const srcRatio = video.videoWidth / video.videoHeight
  const dstRatio = overlayW / overlayH
  let sx = 0
  let sy = 0
  let sw = video.videoWidth
  let sh = video.videoHeight

  if (srcRatio > dstRatio) {
    sw = video.videoHeight * dstRatio
    sx = (video.videoWidth - sw) / 2
  } else if (srcRatio < dstRatio) {
    sh = video.videoWidth / dstRatio
    sy = (video.videoHeight - sh) / 2
  }

  const radius =
    options.shape === 'circle'
      ? overlayW / 2
      : options.shape === 'rounded'
        ? Math.round(overlayW * 0.08)
        : 0

  ctx.save()
  ctx.beginPath()
  if (options.shape === 'circle') {
    ctx.arc(x + overlayW / 2, y + overlayH / 2, overlayW / 2, 0, Math.PI * 2)
  } else if (radius > 0) {
    ctx.roundRect(x, y, overlayW, overlayH, radius)
  } else {
    ctx.rect(x, y, overlayW, overlayH)
  }
  ctx.clip()

  if (options.filterCss && options.filterCss !== 'none') {
    ctx.filter = options.filterCss
  }

  if (options.mirror) {
    ctx.translate(x + overlayW, y)
    ctx.scale(-1, 1)
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, overlayW, overlayH)
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, x, y, overlayW, overlayH)
  }
  ctx.restore()

  // Crisp border around the clipped shape
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.lineWidth = Math.max(2, canvasWidth / 540)
  ctx.beginPath()
  if (options.shape === 'circle') {
    ctx.arc(x + overlayW / 2, y + overlayH / 2, overlayW / 2, 0, Math.PI * 2)
  } else if (radius > 0) {
    ctx.roundRect(x, y, overlayW, overlayH, radius)
  } else {
    ctx.rect(x, y, overlayW, overlayH)
  }
  ctx.stroke()
  ctx.restore()
}

/**
 * Web Worker-driven frame ticker so recording at 30/60fps does not freeze
 * when the recorder tab is backgrounded while capturing another tab or app.
 */
export function createBackgroundTicker(
  fps: number,
  onTick: () => void,
): () => void {
  const intervalMs = Math.max(10, Math.round(1000 / fps))
  const workerSource = `
    let timer = null;
    self.onmessage = (e) => {
      if (e.data.type === 'start') {
        if (timer) clearInterval(timer);
        timer = setInterval(() => self.postMessage('tick'), e.data.intervalMs);
      } else if (e.data.type === 'stop') {
        if (timer) clearInterval(timer);
        timer = null;
      }
    };
  `
  const blob = new Blob([workerSource], { type: 'application/javascript' })
  const workerUrl = URL.createObjectURL(blob)
  const worker = new Worker(workerUrl)

  worker.onmessage = () => onTick()
  worker.postMessage({ type: 'start', intervalMs })

  return () => {
    worker.postMessage({ type: 'stop' })
    worker.terminate()
    URL.revokeObjectURL(workerUrl)
  }
}
