// UI audit capture: screenshots every main view and key feature states across
// viewports and themes, and reports: unnamed controls, off-screen controls,
// axe-core WCAG 2.2 AA violations (colour contrast in both themes), keyboard
// focus stops without a visible indicator, and infinite animations still running
// under prefers-reduced-motion. Usage:
//   node scripts/ui-audit-screenshots.mjs <baseUrl> <outDir>
// Requires a running dev server (npm run dev) and Playwright's Chromium (or Edge).
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'

// axe-core already ships with eslint-plugin-jsx-a11y; inject it rather than adding a dependency.
const AXE_PATH = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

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
// Feature states inside views: [tab, control name] (desktop + mobile, both themes).
const FEATURE_STATES = [
  ['company', 'Products & Sources'], ['company', 'Departments & Org'], ['company', 'Workstreams'], ['company', 'Heartbeats & Budgets'],
  ['marketplace', 'Official MCP'], ['marketplace', 'GitHub'],
  ['brain', 'GBrain'],
]
// Split panels opened from the desktop sidebar (aria-label = panel title).
const PANELS = ['Reasoning Chain', 'Self-Heal Studio', 'Permissions Vault', 'Connected Computers', 'Android & Mobile Control']
const SETTINGS_TABS = ['Connect', 'Voice & Ear', 'Companion', 'Brain & Safety']
const report = { base, unnamedControls: {}, offscreen: {}, axe: {}, contrast: {}, keyboard: {}, reducedMotion: {}, errors: [] }

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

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

async function axe(page, tags) {
  await page.addScriptTag({ path: AXE_PATH }).catch(() => {})
  return page
    .evaluate(async (runTags) => {
      const r = await window.axe.run(document, { runOnly: { type: 'tag', values: runTags }, resultTypes: ['violations'] })
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        count: v.nodes.length,
        samples: v.nodes.slice(0, 6).map((n) => `${n.target.join(' ')} :: ${(n.any[0]?.message || n.failureSummary || '').slice(0, 180)}`),
      }))
    }, tags)
    .catch((e) => [{ id: 'axe-error', count: 0, samples: [String(e).slice(0, 200)] }])
}

async function clickNamed(page, name) {
  const loc = page
    .getByRole('button', { name, exact: true })
    .or(page.getByRole('tab', { name, exact: true }))
    .locator('visible=true')
    .first()
  const fallback = page.getByRole('button', { name }).locator('visible=true').first()
  const target = (await loc.count()) ? loc : fallback
  if (!(await target.count())) return false
  await target.click().catch(() => {})
  return true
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

// Tab through the page; report focus stops whose focus style is invisible.
async function keyboardAudit(page, stops = 40) {
  const seen = []
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab')
    seen.push(
      await page.evaluate(() => {
        const el = document.activeElement
        if (!el || el === document.body) return null
        const cs = getComputedStyle(el)
        const visible =
          (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none')
        return { name: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), visible }
      })
    )
  }
  const real = seen.filter(Boolean)
  return { stops: real.length, invisible: real.filter((s) => !s.visible).map((s) => s.name) }
}

// Falls back to the system Edge when Playwright's bundled Chromium is not installed.
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'msedge' }))
try {
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    const compact = vpName !== 'desktop'
    for (const theme of ['dark', 'light']) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: theme })
      await ctx.addInitScript((t) => localStorage.setItem('nexus-theme', t), theme)
      const page = await ctx.newPage()
      page.on('pageerror', (e) => report.errors.push(`${vpName}/${theme}: ${e.message}`))
      const shot = (name) => page.screenshot({ path: join(out, `${vpName}-${theme}-${name}.png`) })
      const contrast = async (key) => {
        if (vpName !== 'tablet') report.contrast[`${vpName}:${theme}:${key}`] = await axe(page, ['cat.color'])
      }

      await page.goto(`${base}/?view=voice`)
      await settle(page)
      await shot('eva-voice')
      await contrast('eva-voice')

      await page.goto(`${base}/?view=workspace`)
      await settle(page)
      for (const tab of TABS) {
        if (!(await openTab(page, tab, compact))) continue
        await settle(page)
        await shot(`tab-${tab}`)
        if (theme === 'dark') {
          report.unnamedControls[`${vpName}:${tab}`] = await unnamed(page)
          report.offscreen[`${vpName}:${tab}`] = await offscreen(page)
        }
        await contrast(`tab-${tab}`)
        if (vpName === 'desktop' && theme === 'dark') report.axe[tab] = await axe(page, ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      }

      if (vpName !== 'tablet') {
        for (const [tab, name] of FEATURE_STATES) {
          if (!(await openTab(page, tab, compact))) continue
          await settle(page)
          if (!(await clickNamed(page, name))) continue
          await settle(page)
          await shot(`state-${tab}-${slug(name)}`)
          await contrast(`state-${tab}-${slug(name)}`)
          await page.keyboard.press('Escape')
          await page.waitForTimeout(300)
        }
      }

      if (vpName === 'desktop') {
        for (const panel of PANELS) {
          await page.goto(`${base}/?view=workspace`)
          await settle(page)
          if (!(await clickNamed(page, panel))) continue
          await settle(page)
          await shot(`panel-${slug(panel)}`)
          await contrast(`panel-${slug(panel)}`)
        }
        await page.goto(`${base}/?view=workspace`)
        await settle(page)
      }

      if (await openTab(page, 'agent', compact)) await settle(page)
      const settings = page.locator('[aria-label="Open Settings"]:visible').first()
      if (await settings.count()) {
        await settings.click()
        await settle(page)
        await shot('settings')
        await contrast('settings')
        if (vpName === 'desktop') {
          for (const t of SETTINGS_TABS) {
            if (!(await clickNamed(page, t))) continue
            await page.waitForTimeout(500)
            await shot(`settings-${slug(t)}`)
            await contrast(`settings-${slug(t)}`)
          }
        }
        await page.keyboard.press('Escape')
      }
      await page.keyboard.press('Control+k')
      await page.waitForTimeout(500)
      await shot('command-palette')
      await page.keyboard.press('Escape')

      if (vpName === 'mobile') {
        await page.locator('[data-mobile-menu-trigger="1"]:visible').first().click().catch(() => {})
        await page.waitForTimeout(500)
        await shot('nav-drawer')
        await contrast('nav-drawer')
        await page.keyboard.press('Escape')
      }
      if (vpName !== 'tablet') {
        // First paint while views and data are still loading.
        await page.goto(`${base}/?view=workspace`, { waitUntil: 'commit' })
        await page.waitForTimeout(250)
        await shot('loading-first-paint')
      }
      if (vpName === 'desktop') {
        await page.goto(`${base}/?view=workspace`)
        await settle(page)
        report.keyboard[theme] = await keyboardAudit(page)
      }
      await ctx.close()
    }
  }

  // Reduced motion: no infinite animation may keep running.
  for (const view of ['voice', 'workspace']) {
    const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    await page.goto(`${base}/?view=${view}`)
    await settle(page)
    report.reducedMotion[view] = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
        .map((a) => `${a.animationName || a.constructor.name} on ${String(a.effect?.target?.getAttribute?.('class') ?? '').slice(0, 60)}`)
    )
    await ctx.close()
  }
} finally {
  await browser.close()
}

// Summary: contrast violations (nodes) per theme.
const summary = { contrastNodes: { dark: 0, light: 0 }, axeByRule: {} }
for (const [key, list] of Object.entries(report.contrast)) {
  const theme = key.split(':')[1]
  for (const v of list) if (v.id === 'color-contrast') summary.contrastNodes[theme] += v.count
}
for (const list of Object.values(report.axe)) for (const v of list) summary.axeByRule[v.id] = (summary.axeByRule[v.id] ?? 0) + v.count
report.summary = summary
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify({ out, ...summary, keyboard: report.keyboard, reducedMotion: report.reducedMotion, errors: report.errors.length }, null, 2))
