
import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'OpenRec',
  version: '1.0.0',
  description: 'A local-first screen recording application.',
  action: {
    default_title: 'OpenRec',
    default_popup: 'index.html',
  },
})
