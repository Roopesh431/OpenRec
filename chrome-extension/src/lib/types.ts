export type RecordingStatus =
  | 'idle'
  | 'countdown'
  | 'recording'
  | 'paused'
  | 'finished'

export type Quality = '720p' | '1080p'
export type Fps = 30 | 60
export type Format = 'mp4' | 'webm'
export type CaptureMode = 'screen-cam' | 'screen-only' | 'cam-only'
export type CameraPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
export type CameraShape = 'circle' | 'rounded' | 'square'
export type CameraFilter =
  | 'none'
  | 'studio-glow'
  | 'soft-beauty'
  | 'warm-golden'
  | 'crisp-pro'
  | 'bw-noir'

export interface ChapterMark {
  id: string
  timeSeconds: number
  label: string
}

export interface RecordingRecord {
  id: string
  title: string
  createdAt: number
  durationSeconds: number
  width: number
  height: number
  fps: number
  mimeType: string
  sizeBytes: number
  blob: Blob
  thumbnailDataUrl: string
  chapters: ChapterMark[]
}

export type RecordingMetadata = Omit<RecordingRecord, 'blob'>

export interface CutSegment {
  id: string
  start: number
  end: number
}
