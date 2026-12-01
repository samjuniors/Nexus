// UI audit capture: screenshots every main view across viewports and themes,
// and reports unnamed interactive controls. Usage:
//   node scripts/ui-audit-screenshots.mjs <baseUrl> <outDir>
// Requires a running dev server (npm run dev) and Playwright's Chromium.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const base = process.argv[2] ?? 'http://127.0.0.1:3000'
const out = process.argv[3] ?? 'ui-audit-shots'
mkdirSync(out, { recursive: true })

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 834, height: 1112 },
  mobile: { width: 390, height: 844 },
}
const TABS = ['agent', 'company', 'org', 'automations', 'brain', 'artifacts', 'memory', 'marketplace', 'plugins', 'skills', 'tools', 'mcps']
// Labels used by the mobile/tablet navigation drawer (mobile-nav-drawer.tsx).
const COMPACT_LABELS = {
  agent: 'Chat Workspace', company: 'Company HQ', org: 'Team & Org', automations: 'Automations',
  brain: 'Portable Brain', artifacts: 'Artifacts', memory: 'Memory', marketplace: 'Marketplace',
  plugins: 'Plugins', skills: 'Skills', tools: 'Tools', mcps: 'MCP Servers',
}
const report = { base, unnamedControls: {}, offscreen: {}, errors: [] }

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(600)
}

async function unnamed(page) {
  return page.evaluate(() => {
    const els = [...document.querySelectorAll('button, [role="button"], a[href], input, select, textarea')]
    return els
      .filter((el) => {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) return false
        const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim()
        const labelled = el.id && document.querySelector(`label[for="${el.id}"]`)
        const placeholder = el.getAttribute('placeholder')
        return !name && !labelled && !placeholder && !el.getAttribute('aria-labelledby')
      })
      .map((el) => el.outerHTML.slice(0, 160))
  })
}

// Controls pushed past the viewport edge, ignoring intentional horizontal scrollers.
async function offscreen(page) {
  return page.evaluate(() => {
    const scrolls = (el) => {
      for (let a = el.parentElement; a; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX
        if (ox === 'auto' || ox === 'scroll') return true
      }
      return false
    }
    return [...document.querySelectorAll('button, a[href], input, h1, h2')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && r.height && r.bottom > 0 && r.top < innerHeight && (r.right > innerWidth + 1 || r.left < -1) && !scrolls(el)
      })
      .map((el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 60))
  })
}

async function openTab(page, tab, compact) {
  let target = page.locator(`[data-eva-target="nav-${tab}"]:visible`).first()
  if (!compact && !(await target.count())) {
    // Extension tabs live under the collapsed "Capabilities" group.
    await page.getByRole('button', { name: /^Capabilities/ }).first().click().catch(() => {})
    await page.waitForTimeout(300)
    target = page.locator(`[data-eva-target="nav-${tab}"]:visible`).first()
  }
  if (compact) {
    const menu = page.locator('[data-mobile-menu-trigger="1"]:visible').first()
    if (!(await menu.count())) return false
    await menu.click()
    await page.waitForTimeout(500)
    target = page.getByRole('button', { name: COMPACT_LABELS[tab], exact: true }).locator('visible=true').first()
  }
  if (!(await target.count())) return false
  await target.click()
  return true
}

// Falls back to the system Edge when Playwright's bundled Chromium is not installed.
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }))
try {
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    for (const theme of ['dark', 'light']) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: theme })
      await ctx.addInitScript((t) => localStorage.setItem('nexus-theme', t), theme)
      const page = await ctx.newPage()
      page.on('pageerror', (e) => report.errors.push(`${vpName}/${theme}: ${e.message}`))
      const shot = (name) => page.screenshot({ path: join(out, `${vpName}-${theme}-${name}.png`) })

      await page.goto(`${base}/?view=voice`)
      await settle(page)
      await shot('eva-voice')

      await page.goto(`${base}/?view=workspace`)
      await settle(page)
      for (const tab of TABS) {
        if (!(await openTab(page, tab, vpName !== 'desktop'))) continue
        await settle(page)
        await shot(`tab-${tab}`)
        if (theme === 'dark') {
          report.unnamedControls[`${vpName}:${tab}`] = await unnamed(page)
          report.offscreen[`${vpName}:${tab}`] = await offscreen(page)
        }
      }

      if (await openTab(page, 'agent', vpName !== 'desktop')) await settle(page)
      const settings = page.locator('[aria-label="Open Settings"]:visible').first()
      if (await settings.count()) {
        await settings.click()
        await settle(page)
        await shot('settings')
        await page.keyboard.press('Escape')
      }
      await page.keyboard.press('Control+k')
      await page.waitForTimeout(500)
      await shot('command-palette')
      await ctx.close()
    }
  }
} finally {
  await browser.close()
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2))
console.log(`done: ${out}`)
