import { createHash } from 'node:crypto'

export const MAC_PLATFORMS = [
  { key: 'darwin-aarch64', arch: 'aarch64' },
  { key: 'darwin-x86_64', arch: 'x64' },
]

export const LINUX_PLATFORMS = [
  { key: 'linux-x86_64', arch: 'amd64', debArch: 'amd64', rpmArch: 'x86_64' },
  { key: 'linux-aarch64', arch: 'aarch64', debArch: 'arm64', rpmArch: 'aarch64' },
]

const SHA256 = /^[0-9a-f]{64}$/i

export const sha256 = (data) => createHash('sha256').update(data).digest('hex')

export function parseSums(text) {
  const out = new Map()
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line.trim())
    if (m) out.set(m[2], m[1].toLowerCase())
  }
  return out
}

export function renderSums(entries) {
  if (!entries.size) return ''
  return [...entries].map(([name, hash]) => `${hash}  ${name}`).join('\n') + '\n'
}

export function assetDigest(asset) {
  const digest = String(asset?.digest || '')
  if (!digest.startsWith('sha256:')) return null
  const hex = digest.slice('sha256:'.length).toLowerCase()
  return SHA256.test(hex) ? hex : null
}

export function findMacAssets(assets, version) {
  const list = assets || []
  const out = {}
  for (const { key, arch } of MAC_PLATFORMS) {
    const suffix = `_${version}_${arch}.app.tar.gz`
    const archive = list.find((asset) => String(asset.name || '').endsWith(suffix))
    if (!archive) throw new Error(`в релизе ${version} нет macOS-архива обновления для ${arch}`)
    const sig = list.find((asset) => asset.name === `${archive.name}.sig`)
    if (!sig) throw new Error(`в релизе ${version} нет подписи ${archive.name}.sig`)
    out[key] = { archive, sig }
  }
  return out
}

export function findLinuxAssets(assets, version) {
  const list = assets || []
  const out = {}
  for (const spec of LINUX_PLATFORMS) {
    const name = `Epoch.Launcher_${version}_${spec.arch}.AppImage`
    const archive = list.find((asset) => asset.name === name)
    if (!archive) continue
    const sig = list.find((asset) => asset.name === `${name}.sig`)
    if (!sig) throw new Error(`в релизе ${version} нет подписи ${name}.sig`)
    const extra = []
    for (const [suffix, file] of [
      [`${spec.key}-deb`, `Epoch.Launcher_${version}_${spec.debArch}.deb`],
      [`${spec.key}-rpm`, `Epoch.Launcher_${version}_${spec.rpmArch}.rpm`],
    ]) {
      const asset = list.find((item) => item.name === file)
      if (asset) extra.push({ key: suffix, asset })
    }
    out[spec.key] = { archive, sig, extra }
  }
  return out
}

const isUpdaterPlatform = (entry) =>
  entry &&
  typeof entry === 'object' &&
  !Array.isArray(entry) &&
  typeof entry.signature === 'string' &&
  entry.signature.trim() !== ''

export function mergeReleaseManifest(existing, { version, release = {}, platforms, downloads = {} }) {
  if (!version) throw new Error('нужна версия релиза')
  if (existing && existing.version && existing.version !== version) {
    throw new Error(`latest.json от версии ${existing.version}, а релиз ${version}`)
  }
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}
  const rawPlatforms =
    base.platforms && typeof base.platforms === 'object' && !Array.isArray(base.platforms) ? base.platforms : {}
  // Tauri requires every entry in `platforms` to have a `signature`; drop
  // legacy entries (deb/rpm/packages) that broke update parsing for everyone.
  const basePlatforms = Object.fromEntries(Object.entries(rawPlatforms).filter(([, entry]) => isUpdaterPlatform(entry)))
  const rawDownloads =
    base.downloads && typeof base.downloads === 'object' && !Array.isArray(base.downloads) ? base.downloads : {}
  const nextPlatforms = { ...basePlatforms, ...platforms }
  const nextDownloads = { ...rawDownloads, ...downloads }
  const manifest = {
    ...base,
    version,
    notes: base.notes || `Epoch Launcher ${version}`,
    pub_date: base.pub_date || release.published_at || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    platforms: nextPlatforms,
  }
  for (const key of Object.keys(nextPlatforms)) {
    if (!isUpdaterPlatform(nextPlatforms[key])) throw new Error(`у платформы ${key} нет подписи обновления`)
  }
  if (Object.keys(nextDownloads).length) manifest.downloads = nextDownloads
  else delete manifest.downloads
  return manifest
}

export function updateReleaseSums({ existingText, assets, manifestText, hashes = new Map() }) {
  const sums = parseSums(existingText)
  for (const asset of assets || []) {
    if (asset.name === 'SHA256SUMS' || asset.name === 'latest.json') continue
    const hash = hashes.get(asset.name) || assetDigest(asset) || sums.get(asset.name)
    if (!hash) throw new Error(`нет SHA-256 для ${asset.name}`)
    sums.set(asset.name, hash)
  }
  sums.set('latest.json', sha256(manifestText))
  return { entries: sums, text: renderSums(sums) }
}

export async function buildReleaseManifest({
  release,
  version,
  existing,
  fetchText = async (url) => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    return res.text()
  },
  fetchBytes = async (url) => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    return new Uint8Array(await res.arrayBuffer())
  },
}) {
  const assets = release.assets || []
  const platforms = {}
  const downloads = {}
  const hashes = new Map()

  const winSetup = assets.find((asset) => String(asset.name || '').endsWith(`_${version}_x64-setup.exe`))
  const winSig = winSetup ? assets.find((asset) => asset.name === `${winSetup.name}.sig`) : null
  if (winSetup && winSig) {
    let sha256Value = assetDigest(winSetup)
    if (!sha256Value) sha256Value = sha256(await fetchBytes(winSetup.browser_download_url))
    hashes.set(winSetup.name, sha256Value)
    const rawSig = await fetchText(winSig.browser_download_url)
    const signature = rawSig.trim()
    if (!signature) throw new Error(`пустая подпись ${winSig.name}`)
    hashes.set(winSig.name, assetDigest(winSig) || sha256(rawSig))
    platforms['windows-x86_64'] = {
      signature,
      url: winSetup.browser_download_url,
      sha256: sha256Value,
    }
  }

  // macOS releases are paused from time to time: add darwin entries only when
  // both updater archives are present in the release.
  const hasMac = MAC_PLATFORMS.every(({ arch }) =>
    assets.some((asset) => String(asset.name || '').endsWith(`_${version}_${arch}.app.tar.gz`)),
  )
  if (hasMac) {
    const macAssets = findMacAssets(assets, version)
    for (const { key } of MAC_PLATFORMS) {
      const { archive, sig } = macAssets[key]
      let sha256Value = assetDigest(archive)
      if (!sha256Value) sha256Value = sha256(await fetchBytes(archive.browser_download_url))
      hashes.set(archive.name, sha256Value)

      const rawSig = await fetchText(sig.browser_download_url)
      const signature = rawSig.trim()
      if (!signature) throw new Error(`пустая подпись ${sig.name}`)
      const sigHash = assetDigest(sig) || sha256(rawSig)
      hashes.set(sig.name, sigHash)

      platforms[key] = {
        signature,
        url: archive.browser_download_url,
        sha256: sha256Value,
      }
    }
  }

  // Linux: AppImage is the updater payload (with a Tauri signature); deb/rpm
  // are direct downloads only and go under `downloads`. Putting them in
  // `platforms` broke the updater for every OS with "missing field signature".
  const linuxAssets = findLinuxAssets(assets, version)
  for (const { key } of LINUX_PLATFORMS) {
    const found = linuxAssets[key]
    if (!found) continue
    const { archive, sig, extra } = found
    let sha256Value = assetDigest(archive)
    if (!sha256Value) sha256Value = sha256(await fetchBytes(archive.browser_download_url))
    hashes.set(archive.name, sha256Value)

    const rawSig = await fetchText(sig.browser_download_url)
    const signature = rawSig.trim()
    if (!signature) throw new Error(`пустая подпись ${sig.name}`)
    const sigHash = assetDigest(sig) || sha256(rawSig)
    hashes.set(sig.name, sigHash)

    platforms[key] = {
      signature,
      url: archive.browser_download_url,
      sha256: sha256Value,
    }

    for (const { key: extraKey, asset } of extra) {
      let extraHash = assetDigest(asset)
      if (!extraHash) extraHash = sha256(await fetchBytes(asset.browser_download_url))
      hashes.set(asset.name, extraHash)
      downloads[extraKey] = {
        url: asset.browser_download_url,
        sha256: extraHash,
      }
    }
  }

  const manifest = mergeReleaseManifest(existing, { version, release, platforms, downloads })
  const manifestText = JSON.stringify(manifest, null, 2) + '\n'
  return { manifest, manifestText, platforms, downloads, hashes }
}
