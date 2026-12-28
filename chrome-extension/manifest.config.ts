import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'OpenRec',
  version: '1.1.0',
  description:
    'Open-source, local-first Loom alternative. Record 1080p screen + webcam, edit, trim, and download with zero paywalls.',
  icons: {
    16: 'icons/icon16.png',
    32: 'icons/icon32.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  permissions: ['storage', 'unlimitedStorage'],
  action: {
    default_title: 'OpenRec — 1080p Screen & Webcam Recorder',
    default_popup: 'index.html',
    default_icon: {
      16: 'icons/icon16.png',
      32: 'icons/icon32.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
  },
})
