/**
 * Cross-platform launcher for Nexus: starts the Next.js/Eva backend server
 * and launches the native Electron desktop shell once ready.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nextEnv from '@next/env'

const { loadEnvConfig } = nextEnv
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const electronDir = path.join(rootDir, 'electron')

const isProd = process.argv.includes('--prod') || process.env.NEXUS_DESKTOP_MODE === 'production'
loadEnvConfig(rootDir, !isProd)

const PORT = Number(process.env.PORT || 3000)
const HEALTH_URL = `http://127.0.0.1:${PORT}/api/health`

function checkHealth() {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, { timeout: 1500 }, (res) => {
      let data = ''
      res.on('data', (chunk) => {
        data += chunk
      })
      res.on('end', () => {
        try {
          const json = JSON.parse(data)
          resolve(Boolean(json && json.ok))
        } catch {
          resolve(res.statusCode === 200)
        }
      })
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
  })
}

async function waitForServer(timeoutMs = 60000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await checkHealth()) return true
    await new Promise((r) => setTimeout(r, 800))
  }
  return false
}

function killProcessTree(child) {
  if (!child || child.killed) return
  if (process.platform === 'win32' && child.pid) {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      child.kill('SIGTERM')
    }
  } else {
    child.kill('SIGTERM')
  }
}

async function main() {
  console.log('==============================================')
  console.log('       Nexus Agent OS — Desktop Launcher      ')
  console.log('==============================================')

  if (isProd) {
    const buildIdPath = path.join(rootDir, '.next', 'BUILD_ID')
    if (!fs.existsSync(buildIdPath)) {
      console.error('[Nexus] Production build missing (.next/BUILD_ID). Run "npm run build" first.')
      process.exit(1)
    }
    const token = (process.env.NEXUS_OWNER_TOKEN || '').trim()
    if (token.length < 32 || token.length > 512) {
      console.error('[Nexus] NEXUS_OWNER_TOKEN (32-512 chars) is required in production mode. Run "npm run setup:standalone" or set it in .env.')
      process.exit(1)
    }
  }

  let serverProcess = null
  const alreadyRunning = await checkHealth()

  if (alreadyRunning) {
    console.log(`[Nexus] Backend server is already running on port ${PORT}.`)
  } else {
    console.log(`[Nexus] Starting ${isProd ? 'production' : 'development'} backend server on http://127.0.0.1:${PORT}...`)
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
    const serverArgs = ['run', isProd ? 'start' : 'dev']
    serverProcess =
      process.platform === 'win32'
        ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', npmCmd, ...serverArgs], {
            cwd: rootDir,
            stdio: 'inherit',
            env: { ...process.env, PORT: String(PORT) },
          })
        : spawn(npmCmd, serverArgs, {
            cwd: rootDir,
            stdio: 'inherit',
            env: { ...process.env, PORT: String(PORT) },
          })

    serverProcess.on('error', (err) => {
      console.error('[Nexus] Failed to spawn server:', err)
    })

    const ready = await waitForServer(60000)
    if (!ready) {
      console.error('[Nexus] Server failed to become healthy within 60s.')
      if (serverProcess) killProcessTree(serverProcess)
      process.exit(1)
    }
    console.log('[Nexus] Backend server is ready!')
  }

  console.log('[Nexus] Launching Electron desktop shell...')
  const electronExe =
    process.platform === 'win32'
      ? path.join(electronDir, 'node_modules', 'electron', 'dist', 'electron.exe')
      : path.join(electronDir, 'node_modules', '.bin', 'electron')

  const electronProcess = spawn(electronExe, ['.'], {
    cwd: electronDir,
    stdio: 'inherit',
    env: { ...process.env, NEXUS_APP_URL: `http://127.0.0.1:${PORT}` },
  })

  const cleanup = () => {
    if (serverProcess) {
      console.log('\n[Nexus] Electron closed. Shutting down backend server...')
      killProcessTree(serverProcess)
      serverProcess = null
    }
  }

  process.on('SIGINT', () => {
    cleanup()
    process.exit(0)
  })
  process.on('SIGTERM', () => {
    cleanup()
    process.exit(0)
  })

  electronProcess.on('exit', (code) => {
    cleanup()
    process.exit(code ?? 0)
  })
}

main().catch((err) => {
  console.error('[Nexus] Unexpected error:', err)
  process.exit(1)
})
