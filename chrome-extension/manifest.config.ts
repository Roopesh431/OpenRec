import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'OpenRec',
  version: '1.1.0',
  description:
    'Open-source, local-first Loom alternative. Record 1080p screen + webcam, edit, trim, and download with zero paywalls.',
  permissions: ['storage', 'unlimitedStorage'],
  action: {
    default_title: 'OpenRec',
    default_popup: 'index.html',
  },
})
