/**
 * Idempotent initialization for running Nexus as a standalone production app:
 * - ensures agent-workspace/ exists
 * - initializes .env from .env.example if missing, populating DATABASE_URL,
 *   NEXUS_BIND_HOST, and a private 48-character NEXUS_OWNER_TOKEN when empty
 * - runs Prisma client generation and SQLite schema push (prisma/db/custom.db)
 * - ensures Electron desktop dependencies are installed
 */
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const envPath = path.join(rootDir, '.env')
const envExamplePath = path.join(rootDir, '.env.example')

function run(cmd, args, cwd = rootDir) {
  const res =
    process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', cmd, ...args], { cwd, stdio: 'inherit' })
      : spawnSync(cmd, args, { cwd, stdio: 'inherit' })
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`)
  }
}

function upsertEnvVar(raw, key, value, { onlyIfEmpty = true } = {}) {
  const lines = raw.split(/\r?\n/)
  const pattern = new RegExp(`^\\s*${key}\\s*=(.*)$`)
  let found = false
  let changed = false

  const updated = lines.map((line) => {
    const match = line.match(pattern)
    if (!match) return line
    found = true
    const current = match[1].trim().replace(/^["']|["']$/g, '')
    if (onlyIfEmpty && current.length > 0) return line
    changed = true
    return `${key}=${value}`
  })

  if (!found) {
    if (updated.length > 0 && updated[updated.length - 1] !== '') updated.push('')
    updated.push(`${key}=${value}`)
    changed = true
  }

  return { content: updated.join('\n'), changed }
}

function main() {
  fs.mkdirSync(path.join(rootDir, 'agent-workspace'), { recursive: true })

  let envContent = ''
  if (fs.existsSync(envPath)) {
    envContent = fs.readFileSync(envPath, 'utf8')
  } else if (fs.existsSync(envExamplePath)) {
    envContent = fs.readFileSync(envExamplePath, 'utf8')
    console.log('[Nexus Setup] Created .env from .env.example.')
  }

  let dirty = !fs.existsSync(envPath)
  const dbRes = upsertEnvVar(envContent, 'DATABASE_URL', '"file:./db/custom.db"', { onlyIfEmpty: true })
  envContent = dbRes.content
  dirty = dirty || dbRes.changed

  const bindRes = upsertEnvVar(envContent, 'NEXUS_BIND_HOST', '127.0.0.1', { onlyIfEmpty: true })
  envContent = bindRes.content
  dirty = dirty || bindRes.changed

  const generatedToken = crypto.randomBytes(36).toString('base64url')
  const tokenRes = upsertEnvVar(envContent, 'NEXUS_OWNER_TOKEN', generatedToken, { onlyIfEmpty: true })
  envContent = tokenRes.content
  dirty = dirty || tokenRes.changed

  if (dirty) {
    fs.writeFileSync(envPath, envContent, { encoding: 'utf8', mode: 0o600 })
    if (tokenRes.changed) {
      console.log('[Nexus Setup] Generated a private 48-char NEXUS_OWNER_TOKEN in .env (use it to unlock /access in production mode).')
    }
  } else {
    console.log('[Nexus Setup] .env already configured.')
  }

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'

  console.log('[Nexus Setup] Generating Prisma client and pushing SQLite schema...')
  run(npxCmd, ['prisma', 'generate'])
  run(npxCmd, ['prisma', 'db', 'push', '--skip-generate'])

  const electronBin =
    process.platform === 'win32'
      ? path.join(rootDir, 'electron', 'node_modules', '.bin', 'electron.cmd')
      : path.join(rootDir, 'electron', 'node_modules', '.bin', 'electron')

  if (!fs.existsSync(electronBin)) {
    console.log('[Nexus Setup] Installing Electron desktop shell dependencies...')
    run(npmCmd, ['--prefix', 'electron', 'install'])
  } else {
    console.log('[Nexus Setup] Electron binary already installed.')
  }

  console.log('[Nexus Setup] Standalone prerequisites are ready. Run "npm run build" then "npm run desktop:prod".')
}

main()
