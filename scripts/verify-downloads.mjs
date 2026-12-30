#!/usr/bin/env node
  
                                                                       
  
                                                                         
                                                                              
                                                                                 
                         
                                                                   
                                                                              
                             
  
                                                                                  
  
                                        
   
import { createHash } from 'node:crypto'
import { appendFileSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const CDN = 'https://cdn.cheesestd.xyz'
const REPO = 'cheesestd/launcher'
const SHA = /^[0-9a-f]{64}$/
const UA = { 'User-Agent': 'cheese-studio-verify-downloads (+https://github.com/cheesestd/launcher)' }

const problems = []
const rows = []

async function get(url) {
  const res = await fetch(url, { headers: UA, redirect: 'follow' })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res
}

                                                                              
async function digest(url) {
  const res = await get(url)
  const hash = createHash('sha256')
  const head = []
  let size = 0
  for await (const chunk of res.body) {
    hash.update(chunk)
    if (size < 4096) head.push(Buffer.from(chunk))
    size += chunk.length
  }
  return { sha256: hash.digest('hex'), size, head: Buffer.concat(head) }
}

                                                                      
export function hasAuthenticode(head) {
  if (head.length < 0x40 || head.readUInt16LE(0) !== 0x5a4d) return false
  const pe = head.readUInt32LE(0x3c)
  if (pe + 24 + 240 > head.length) return false
  const magic = head.readUInt16LE(pe + 24)
  const dirs = pe + 24 + (magic === 0x10b ? 96 : 112)
  return head.readUInt32LE(dirs + 8 * 4 + 4) > 0
}

export function parseSums(text) {
  const out = new Map()
  for (const line of text.split('\n')) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim())
    if (m) out.set(m[2], m[1])
  }
  return out
}

const fail = (what) => {
  problems.push(what)
  console.error('✗ ' + what)
}

async function verifyRelease() {
  const manifest = await (await get(`${CDN}/launcher/latest.json?t=${Date.now()}`)).json()
  const version = String(manifest.version || '')
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`the manifest has no version: ${version}`)
  const sums = parseSums(await (await get(`https://github.com/${REPO}/releases/download/v${version}/SHA256SUMS`)).text())
  if (!sums.size) throw new Error(`SHA256SUMS of release v${version} is empty`)
  console.log(`Manifest: ${version}, release SHA256SUMS lists ${sums.size} files`)
  const entries = [
    ...Object.entries(manifest.platforms || {}).map(([key, entry]) => [key, entry, true]),
    ...Object.entries(manifest.downloads || {}).map(([key, entry]) => [key, entry, false]),
  ]
  for (const [key, entry, needsSignature] of entries) {
    const url = entry.url || entry.github
    if (needsSignature && (typeof entry.signature !== 'string' || !entry.signature.trim())) {
      fail(`${key}: update platform entry has no signature`)
      continue
    }
    if (!url) {
      fail(`${key}: the manifest entry has no url`)
      continue
    }
    const asset = decodeURIComponent(new URL(url).pathname.split('/').pop())
    const want = sums.get(asset)
    if (!want) {
      fail(`${key}: file ${asset} is not in SHA256SUMS of release v${version}`)
      continue
    }
    if (!SHA.test(entry.sha256 || '') || entry.sha256 !== want) fail(`${key}: the checksum in the manifest does not match SHA256SUMS (${asset})`)
    const got = await digest(url)
    const ok = got.sha256 === want
    if (!ok) fail(`${key}: the storage served a different file: ${got.sha256}, the release has ${want} (${url})`)
    rows.push([key, asset, (got.size / 1048576).toFixed(1) + ' MB', ok ? 'matches release v' + version : 'MISMATCH'])
    console.log(`${ok ? '✓' : '✗'} ${key}: ${asset}`)
  }
  return version
}

async function verifySite() {
  const list = JSON.parse(readFileSync(new URL('../installer/site-files.json', import.meta.url), 'utf8'))
  for (const file of list.files) {
    if (!file.sha256) {
      console.log(`… ${file.name}: hash is not filled yet`)
      continue
    }
    const got = await digest(list.base + file.name)
    let ok = got.sha256 === file.sha256
    if (!ok) fail(`setup/${file.name}: storage has ${got.sha256}, the list has ${file.sha256}`)
    if (file.signed === 'authenticode' && !hasAuthenticode(got.head)) {
      ok = false
      fail(`setup/${file.name}: no Authenticode signature`)
    }
    rows.push(['setup/', file.name, (got.size / 1048576).toFixed(1) + ' MB', ok ? 'matches the list · ' + file.signer : 'MISMATCH'])
    console.log(`${ok ? '✓' : '✗'} setup/${file.name}`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  let version = ''
  try {
    version = await verifyRelease()
    await verifySite()
  } catch (e) {
    fail(String(e?.message || e))
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const table = ['| Source | File | Size | Result |', '| --- | --- | --- | --- |', ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')
    const head = problems.length ? `## Mismatches: ${problems.length}\n\n${problems.map((p) => '- ' + p).join('\n')}\n\n` : `## Everything that is served matches release ${version}\n\n`
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, head + table + '\n')
  }
  if (problems.length) process.exit(1)
  console.log(`Done: ${rows.length} files, no mismatches`)
}
