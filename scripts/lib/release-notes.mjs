const PUBLIC_REPO_RAW = 'https://raw.githubusercontent.com/cheesestd/launcher'
const SITE = 'https://cheesestd.xyz/launcher'
const MAX_CHANGES = 20

const CHANGE_SUBJECT = /^(?:feat|fix|perf)(?:\([^)]*\))?!?:\s*(.+)$/i

const DOWNLOADS = [
  { os: 'windows', label: 'Windows' },
  { os: 'macos', label: 'macOS' },
  { os: 'linux', label: 'Linux' },
]

const VERSION_FILES = [
  { key: 'windows-x86_64', label: 'Windows, installer' },
  { key: 'linux-x86_64', label: 'Linux, AppImage' },
  { key: 'linux-x86_64-deb', label: 'Linux, deb' },
  { key: 'linux-x86_64-rpm', label: 'Linux, rpm' },
]

                                                                                                               
export const sourceCommitOf = (message) =>
  /^Source-Commit: ([0-9a-f]{7,40})$/m.exec(message || '')?.[1] ?? /Собрано из ([0-9a-f]{7,40})\./.exec(message || '')?.[1] ?? null

                                                                        
export function publicCommitBody({ changes = [], source }) {
  const shown = changes.slice(0, MAX_CHANGES).map((line) => `- ${line}`)
  if (changes.length > MAX_CHANGES) shown.push(`- and ${changes.length - MAX_CHANGES} more`)
  return [shown.length ? shown.join('\n') : 'Internal changes, nothing new for players.', `Source-Commit: ${source}`].join('\n\n')
}

                                                                                                    
                                                                                                   
const CYRILLIC = /[\u0400-\u04FF]/
const CHANGELOG_TRAILER = /^Changelog:\s*(.+)$/im

export function changesFromCommits(commits) {
  const seen = new Set()
  const out = []
  for (const commit of commits) {
    const { subject, body = '' } = typeof commit === 'string' ? { subject: commit } : commit
    const typed = CHANGE_SUBJECT.exec(subject.trim())
    if (!typed) continue
    const text = (CHANGELOG_TRAILER.exec(body)?.[1] ?? typed[1]).trim()
    if (!text || CYRILLIC.test(text)) continue
    const line = text[0].toUpperCase() + text.slice(1)
    if (seen.has(line)) continue
    seen.add(line)
    out.push(line)
  }
  return out
}

export const changesFromSubjects = changesFromCommits

const fileName = (url) => decodeURIComponent(new URL(url).pathname.split('/').pop())

export function releaseNotes({ version, changes = [], platforms = {}, downloads = {} }) {
  const buttons = DOWNLOADS.map(
    ({ os, label }) =>
      `<a href="${SITE}/dl/${os}"><img src="${PUBLIC_REPO_RAW}/v${version}/.github/readme/download-${os}-en.png" width="260" alt="Download for ${label}"></a>`,
  ).join('\n')

  const parts = [
    `<p>\n${buttons}\n</p>`,
    `GitHub Actions built every file in this release from the code under tag \`v${version}\`. Nobody touched them by hand. To check any file: \`gh attestation verify <file> -R cheesestd/launcher\`. Details: [SAFETY.md](https://github.com/cheesestd/launcher/blob/v${version}/SAFETY.md).`,
    `The installer always installs the latest version. Antivirus scan results: [cheesestd.xyz/launcher/antivirus](${SITE}/antivirus).`,
    `Windows builds are code signed through the SignPath Foundation open-source program.`,
  ]

  if (changes.length) {
    const shown = changes.slice(0, MAX_CHANGES).map((line) => `- ${line}`)
    if (changes.length > MAX_CHANGES) shown.push(`- and ${changes.length - MAX_CHANGES} more`)
    parts.push(`### What's new\n\n${shown.join('\n')}`)
  }

  const files = { ...downloads, ...platforms }
  const rows = VERSION_FILES.filter(({ key }) => files[key]?.url).map(
    ({ key, label }) => `| ${label} | [${fileName(files[key].url)}](${files[key].url}) |`,
  )
  if (rows.length) {
    parts.push(`<details>\n<summary>Files of this exact version</summary>\n\n| System | File |\n| --- | --- |\n${rows.join('\n')}\n</details>`)
  }

  return parts.join('\n\n') + '\n'
}
