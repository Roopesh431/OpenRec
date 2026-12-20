import type { RecordingMetadata, RecordingRecord } from './types'

const DB_NAME = 'openrec-db'
const DB_VERSION = 1
const STORE_NAME = 'recordings'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('createdAt', 'createdAt', { unique: false })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB'))
  })
}

export async function saveRecording(record: RecordingRecord): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(record)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('Failed to save recording'))
    }
  })
}

export async function listRecordings(): Promise<RecordingMetadata[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const request = store.openCursor(null, 'prev')
    const items: RecordingMetadata[] = []

    request.onsuccess = () => {
      const cursor = request.result
      if (cursor) {
        const value = cursor.value as RecordingRecord
        const { blob: _blob, ...meta } = value
        void _blob
        items.push(meta)
        cursor.continue()
      } else {
        db.close()
        items.sort((a, b) => b.createdAt - a.createdAt)
        resolve(items)
      }
    }

    request.onerror = () => {
      db.close()
      reject(request.error ?? new Error('Failed to list recordings'))
    }
  })
}

export async function getRecording(
  id: string,
): Promise<RecordingRecord | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const request = tx.objectStore(STORE_NAME).get(id)
    request.onsuccess = () => {
      db.close()
      resolve((request.result as RecordingRecord | undefined) ?? null)
    }
    request.onerror = () => {
      db.close()
      reject(request.error ?? new Error('Failed to load recording'))
    }
  })
}

export async function updateRecordingMeta(
  id: string,
  patch: Partial<Pick<RecordingRecord, 'title' | 'chapters'>>,
): Promise<void> {
  const existing = await getRecording(id)
  if (!existing) return
  await saveRecording({ ...existing, ...patch })
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('Failed to delete recording'))
    }
  })
}

export function captureThumbnailFromBlob(blob: Blob): Promise<string> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'metadata'

    let settled = false
    const finish = (dataUrl: string) => {
      if (settled) return
      settled = true
      URL.revokeObjectURL(url)
      resolve(dataUrl)
    }

    const timeout = window.setTimeout(() => finish(''), 4000)

    video.onloadeddata = () => {
      const targetTime =
        Number.isFinite(video.duration) && video.duration > 0.5 ? 0.35 : 0
      video.currentTime = targetTime
    }

    video.onseeked = () => {
      window.clearTimeout(timeout)
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 320
        canvas.height = 180
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          finish('')
          return
        }
        ctx.fillStyle = '#0b0c10'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
        finish(canvas.toDataURL('image/jpeg', 0.78))
      } catch {
        finish('')
      }
    }

    video.onerror = () => {
      window.clearTimeout(timeout)
      finish('')
    }

    video.src = url
  })
}
