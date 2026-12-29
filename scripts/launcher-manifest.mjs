#!/usr/bin/env node
/**
 * Собирает latest.json и SHA256SUMS релиза лаунчера вместе с macOS-архивами
 * обновления и Linux-сборками (AppImage, deb, rpm) и, по флагу, загружает их
 * в GitHub Release и на CDN.
 *
 * Использование:
 *   node scripts/launcher-manifest.mjs --tag v2.3.2 [--repo cheesestd/launcher]
 *        [--out-dir build/release-2.3.2] [--notes-file notes.md]
 *        [--upload-release] [--publish-cdn]
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  assetDigest,
  buildReleaseManifest,
  parseSums,
  sha256,
  updateReleaseSums,
} from './lib/launcher-manifest.mjs'

const UA = { 'User-Agent': 'cheese-studio-launcher-manifest (+https://github.com/cheesestd/launcher)' }
const API = (process.env.EPOCH_API_BASE || 'https://api.cheesestd.xyz/v2').replace(/\/+$/, '')
const CDN = (process.env.EPOCH_CDN_BASE || 'https://cdn.cheesestd.xyz').replace(/\/+$/, '')

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  if (index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith('--')) return process.argv[index + 1]
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

function flag(name) {
  return process.argv.includes(`--${name}`)
}

async function fetchText(url) {
  const res = await fetch(url, { headers: UA })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

function ghRaw(args) {
  return execFileSync('gh', args, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 512 << 20 })
}

async function cdnToken() {
  if (process.env.CDN_ADMIN_TOKEN) return process.env.CDN_ADMIN_TOKEN
  const email = process.env.CDN_ADMIN_EMAIL
  const password = process.env.CDN_ADMIN_PASSWORD
  if (!email || !password) {
    throw new Error('для --publish-cdn нужны CDN_ADMIN_TOKEN или CDN_ADMIN_EMAIL и CDN_ADMIN_PASSWORD')
  }
  const res = await fetch(`${API}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...UA },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`вход администратора для CDN: HTTP ${res.status} ${await res.text()}`)
  const data = await res.json()
  if (!data?.token) throw new Error('сервер не вернул токен администратора для CDN')
  return String(data.token)
}

async function publishCdn(manifestText) {
  const token = await cdnToken()
  const form = new FormData()
  form.append('file', new Blob([manifestText], { type: 'application/json' }), 'latest.json')
  const res = await fetch(`${API}/admin/cdn/upload?path=launcher/latest.json`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, ...UA },
    body: form,
  })
  if (!res.ok) throw new Error(`загрузка latest.json на CDN: HTTP ${res.status} ${await res.text()}`)
  const result = await res.json()
  const served = await fetch(`${CDN}/launcher/latest.json?t=${Date.now()}`, { headers: UA })
  if (!served.ok) throw new Error(`проверка CDN: HTTP ${served.status}`)
  const parsed = JSON.parse(await served.text())
  const want = JSON.parse(manifestText)
  const missing = Object.keys(want.platforms || {}).filter((key) => !parsed.platforms?.[key])
  if (parsed.version !== want.version || missing.length) {
    throw new Error(`CDN отдаёт не тот latest.json: версия ${parsed.version}, нет платформ ${missing.join(', ') || '—'}`)
  }
  return result
}

async function main() {
  const tag = arg('tag')
  if (!tag) throw new Error('укажите --tag vX.Y.Z')
  const version = tag.replace(/^v/, '')
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`'${tag}' не похож на релиз лаунчера`)
  const repo = arg('repo', process.env.GITHUB_REPOSITORY || 'cheesestd/launcher')
  const outDir = resolve(arg('out-dir', '.'))
  const notesFile = arg('notes-file')

  const gh = (...args) =>
    execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

  const release = JSON.parse(gh('api', `repos/${repo}/releases/tags/${tag}`))
  const assets = release.assets || []
  const latestAsset = assets.find((asset) => asset.name === 'latest.json')
  const sumsAsset = assets.find((asset) => asset.name === 'SHA256SUMS')

  const assetByUrl = new Map(assets.map((asset) => [asset.browser_download_url, asset]))
  const readAsset = (url) => {
    const asset = assetByUrl.get(url)
    if (!asset) throw new Error(`неизвестный файл релиза: ${url}`)
    return ghRaw(['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${asset.id}`])
  }
  const fetchReleaseText = async (url) => readAsset(url).toString('utf8')
  const fetchReleaseBytes = async (url) => new Uint8Array(readAsset(url))

  let existing = latestAsset ? JSON.parse(readAsset(latestAsset.browser_download_url).toString('utf8')) : null
  if (notesFile) {
    const notes = readFileSync(notesFile, 'utf8').trim()
    if (!notes) throw new Error(`пустой файл заметок: ${notesFile}`)
    existing = { ...(existing || {}), notes }
  }
  const existingSums = sumsAsset ? readAsset(sumsAsset.browser_download_url).toString('utf8') : ''

  const built = await buildReleaseManifest({
    release,
    version,
    existing,
    fetchText: fetchReleaseText,
    fetchBytes: fetchReleaseBytes,
  })
  const oldSums = parseSums(existingSums)
  for (const asset of assets) {
    if (asset.name === 'SHA256SUMS' || asset.name === 'latest.json') continue
    if (built.hashes.has(asset.name) || assetDigest(asset) || oldSums.has(asset.name)) continue
    if (!asset.browser_download_url) throw new Error(`нет SHA-256 для ${asset.name}`)
    built.hashes.set(asset.name, sha256(readAsset(asset.browser_download_url)))
  }
  const sums = updateReleaseSums({
    existingText: existingSums,
    assets,
    manifestText: built.manifestText,
    hashes: built.hashes,
  })

  mkdirSync(outDir, { recursive: true })
  const manifestPath = join(outDir, 'latest.json')
  const sumsPath = join(outDir, 'SHA256SUMS')
  writeFileSync(manifestPath, built.manifestText)
  writeFileSync(sumsPath, sums.text)
  console.log(`${manifestPath}: версия ${version}, платформы ${Object.keys(built.manifest.platforms).join(', ')}`)

  if (flag('upload-release')) {
    gh('release', 'upload', tag, manifestPath, sumsPath, '--clobber', '--repo', repo)
    console.log(`загружено в GitHub Release ${tag}: latest.json, SHA256SUMS`)
  }
  if (flag('publish-cdn')) {
    const result = await publishCdn(built.manifestText)
    console.log(`опубликовано на CDN: ${result.url || `${CDN}/launcher/latest.json`} (${result.sha256 || 'sha256 не указан'})`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    await main()
  } catch (error) {
    console.error(String(error?.message || error))
    process.exit(1)
  }
}
