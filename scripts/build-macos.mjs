#!/usr/bin/env node
/**
 * Сборка macOS-версии Epoch Launcher: фронтенд, cargo под выбранную
 * архитектуру и .app/.dmg через scripts/macos-bundle.mjs.
 *
 * Использование:
 *   bun scripts/build-macos.mjs [--target=aarch64-apple-darwin|x86_64-apple-darwin]
 *                               [--skip-frontend] [--skip-update-sign]
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tauriDir = join(root, 'src-tauri')

const SUPPORTED = ['aarch64-apple-darwin', 'x86_64-apple-darwin']
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')))
const explicitTarget = process.argv
  .slice(2)
  .find((a) => a.startsWith('--target='))
  ?.slice('--target='.length)
const target =
  explicitTarget ??
  (process.arch === 'arm64'
    ? 'aarch64-apple-darwin'
    : process.arch === 'x64'
      ? 'x86_64-apple-darwin'
      : '')

if (!SUPPORTED.includes(target)) {
  console.error(
    `Укажите --target=${SUPPORTED.join(' или --target=')} (сейчас ${target || process.arch})`,
  )
  process.exit(2)
}

const conf = JSON.parse(readFileSync(join(tauriDir, 'tauri.conf.json'), 'utf8'))
const minimumSystemVersion = conf.bundle?.macOS?.minimumSystemVersion ?? '11.0'

function run(command, args, { cwd = root, env = {} } = {}) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      env: { ...process.env, ...env },
    })
    child.on('error', fail)
    child.on('close', (code) =>
      code === 0 ? done() : fail(new Error(`${command} ${args.join(' ')} завершился с кодом ${code}`)),
    )
  })
}

try {
  if (!flags.has('--skip-frontend')) {
    await run('bun', ['run', 'build:epoch'])
  }
  await run(
    'cargo',
    ['build', '--release', '--target', target, '--features', 'tauri/custom-protocol'],
    { cwd: tauriDir, env: { MACOSX_DEPLOYMENT_TARGET: minimumSystemVersion } },
  )
  const bundleArgs = [join(root, 'scripts', 'macos-bundle.mjs'), `--target=${target}`]
  if (flags.has('--skip-update-sign')) bundleArgs.push('--skip-update-sign')
  await run('bun', bundleArgs)

  const out = join(tauriDir, 'target', target, 'release', 'bundle')
  console.log(`\nГотово: ${join(out, 'macos', `${conf.productName}.app`)}`)
  console.log(`DMG: ${join(out, 'dmg')}`)
} catch (error) {
  console.error(`\n${error.message}`)
  process.exit(1)
}
