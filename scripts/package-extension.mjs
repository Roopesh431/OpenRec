import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(import.meta.dirname, '..')
const extDir = resolve(rootDir, 'chrome-extension')
const distDir = resolve(extDir, 'dist')
const outDir = resolve(rootDir, 'release')

if (!existsSync(distDir)) {
  throw new Error('dist/ not found. Run "npm run build" in chrome-extension first.')
}

const manifest = JSON.parse(
  readFileSync(resolve(distDir, 'manifest.json'), 'utf8'),
)
const version = manifest.version || '1.1.0'
const zipName = `openrec-chrome-extension-v${version}.zip`
const zipPath = resolve(outDir, zipName)

mkdirSync(outDir, { recursive: true })
if (existsSync(zipPath)) rmSync(zipPath)

if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path "${distDir}\\*" -DestinationPath "${zipPath}" -Force`,
    ],
    { stdio: 'inherit' },
  )
} else {
  execFileSync('zip', ['-r', zipPath, '.'], {
    cwd: distDir,
    stdio: 'inherit',
  })
}

console.log(`Packaged installable extension: ${zipPath}`)
