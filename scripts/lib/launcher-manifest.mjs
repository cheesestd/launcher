import { createHash } from 'node:crypto'

export const MAC_PLATFORMS = [
  { key: 'darwin-aarch64', arch: 'aarch64' },
  { key: 'darwin-x86_64', arch: 'x64' },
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

export function mergeReleaseManifest(existing, { version, release = {}, platforms }) {
  if (!version) throw new Error('нужна версия релиза')
  if (existing && existing.version && existing.version !== version) {
    throw new Error(`latest.json от версии ${existing.version}, а релиз ${version}`)
  }
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}
  const basePlatforms =
    base.platforms && typeof base.platforms === 'object' && !Array.isArray(base.platforms) ? base.platforms : {}
  return {
    ...base,
    version,
    notes: base.notes || `Epoch Launcher ${version}`,
    pub_date: base.pub_date || release.published_at || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    platforms: { ...basePlatforms, ...platforms },
  }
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
  const macAssets = findMacAssets(assets, version)
  const platforms = {}
  const hashes = new Map()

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

  const manifest = mergeReleaseManifest(existing, { version, release, platforms })
  const manifestText = JSON.stringify(manifest, null, 2) + '\n'
  return { manifest, manifestText, platforms, hashes }
}
