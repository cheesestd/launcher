#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

const SKIP_DIRS = new Set(['logs', 'crash-reports', 'saves', 'screenshots', 'downloads', 'dynamic-resource-pack-cache'])
const SKIP_FILES = new Set(['manifest.json', 'minecraftinstance.json', '.DS_Store', 'Thumbs.db', 'desktop.ini', 'usercache.json'])

function argsOf(argv) {
  const out = { files: [] }
  for (let i = 0; i < argv.length; ++i) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      out.files.push(arg)
      continue
    }
    const eq = arg.indexOf('=')
    const key = eq > 0 ? arg.slice(2, eq) : arg.slice(2)
    const value = eq > 0 ? arg.slice(eq + 1) : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'
    out[key] = value
  }
  return out
}

function skipped(name) {
  return SKIP_FILES.has(name) || name.endsWith('.log') || name.endsWith('.tmp')
}

async function walk(root, dir = root, out = [], include = null) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    if (include && dir === root && !include.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      await walk(root, full, out, include)
      continue
    }
    if (!entry.isFile() || skipped(entry.name)) continue
    if (include && dir === root) continue
    out.push(full)
  }
  return out
}

async function digest(path) {
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
    size += chunk.length
  }
  return { sha256: hash.digest('hex'), size }
}

export function packPath(root, full) {
  return relative(root, full).split(sep).join('/')
}

export function manifestSummary(manifest) {
  const size = manifest.files.reduce((sum, file) => sum + file.size, 0)
  return { files: manifest.files.length, size }
}

export function latestOf(manifest) {
  return {
    pack: manifest.pack,
    name: manifest.name,
    version: manifest.version,
    minecraft: manifest.minecraft,
    loader: manifest.loader,
    loaderVersion: manifest.loaderVersion,
    ramMb: manifest.ramMb,
    ...(manifest.server ? { server: manifest.server } : {}),
    totalSize: manifest.files.reduce((sum, file) => sum + file.size, 0),
    manifest: `${manifest.pack}/${manifest.version}/manifest.json`,
  }
}

async function main() {
  const args = argsOf(process.argv.slice(2))
  const root = args.files[0] ?? process.cwd()
  const pack = args.pack ?? 'epoch'
  const version = args.version ?? '0.0.1'
  const out = args.out ?? join(root, '..')

  const include = args.include
    ? new Set(String(args.include).split(',').map((s) => s.trim()).filter(Boolean))
    : null
  const paths = (await walk(root, root, [], include)).sort()
  const files = []
  for (const full of paths) {
    const info = await stat(full)
    const hash = await digest(full)
    files.push({ path: packPath(root, full), size: info.size, sha256: hash.sha256 })
  }

  const manifest = {
    pack,
    name: args.name ?? pack,
    version,
    minecraft: args.mc ?? '1.20.1',
    loader: args.loader ?? 'forge',
    loaderVersion: args['loader-version'] ?? '',
    ramMb: Number(args.ram ?? 8192),
    server: args.server ? { name: args['server-name'] ?? pack, address: args.server } : null,
    files,
  }

  await mkdir(out, { recursive: true })
  await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n')
  await writeFile(join(out, 'latest.json'), JSON.stringify(latestOf(manifest), null, 2) + '\n')

  const summary = manifestSummary(manifest)
  console.log(`${pack} ${version}: ${summary.files} файлов, ${(summary.size / 1048576).toFixed(1)} МБ`)
}

if (import.meta.main ?? process.argv[1]?.endsWith('pack-manifest.mjs')) await main()
