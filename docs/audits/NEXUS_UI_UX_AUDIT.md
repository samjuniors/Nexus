# Nexus UI/UX Audit — 2026-12-01

Branch: `feat/ui-ux-audit-polish`, based on `feat/real-company-connect-and-permissions` @ `3923f1e` (draft PR #3, not yet merged to `main`). The working tree was clean at the start. Only UI changes: no API, database schema, permission, security or Nerve Core changes.

## Method

- Ran the documented dev workflow (`tsx server.ts`, loopback `127.0.0.1:3100`, `ownerAuth=false` in dev) against the existing local data.
- Drove the running app with Playwright (`scripts/ui-audit-screenshots.mjs`, system Edge because Playwright's bundled Chromium build was missing). For every main view it saves a screenshot at 3 viewports × 2 themes, and on each view it lists:
  - interactive controls with no accessible name;
  - controls pushed off-screen, outside intentional horizontal scrollers;
  - uncaught page errors.
- Viewports: desktop 1440×900, tablet 834×1112, mobile 390×844. Themes: dark and light (`nexus-theme` storage key).
- Screenshots: `.ui-audit/before/` (29) and `.ui-audit/after/` (87). They are **local only and gitignored**, because the repository is public and the screenshots show local runtime data (company, missions, permission requests). Regenerate them with:
  `node scripts/ui-audit-screenshots.mjs http://127.0.0.1:3000 .ui-audit/after`

The baseline run covered desktop for 7 workspace tabs, plus Eva Voice Focus, Settings and the command palette on every viewport. Mobile/tablet navigation and the tabs under "Capabilities" were not reached because of script selector gaps. The final run covers all 12 tabs on all viewports and both themes.

## Screens inspected

Eva Voice Focus (the home screen on desktop, tablet and phone), Agent chat with the mission timeline and composer, Company HQ, Team & Org, Automations, Portable Brain (including the knowledge-graph section), Artifacts, Memory, Marketplace, Plugins, Skills, Tools, MCP Servers, Settings modal (Workspace tab), command palette (⌘K), permission request popup, mobile navigation drawer and Material bottom nav.

## Findings

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | High (identity) | The whole palette and utility layer was labelled "Desktop Commander", with comments saying values were "extracted directly from desktopcommander.app". The `dc-*` tokens and the cobalt accent belonged to another product, not Nexus. | Fixed: new Nexus "Graphite & Silver" tokens, `dc-*` renamed to `nx-*`, borrowed branding removed |
| 2 | High (a11y) | Looping animations (shimmer text and lines, pulse dots, rings, spinners) ignored `prefers-reduced-motion`. Only GBrain had a reduced-motion rule. | Fixed: global reduced-motion rule |
| 3 | High (a11y) | Brain → Knowledge graph refresh button was icon-only with no accessible name (found by the automated scan). | Fixed: `aria-label` and `title` |
| 4 | Medium (responsive) | Company HQ header on mobile: the action group was `shrink-0`, so "Run Team Cycle" was clipped past the viewport edge. | Fixed: the group can shrink and wrap |
| 5 | Medium (visual) | Permission popup: "Allow Always" / "Allow Once" wrapped onto two lines at desktop and mobile widths, giving uneven buttons on a security-critical prompt. | Fixed: `whitespace-nowrap`, tighter padding |
| 6 | Medium (consistency) | The selected/active state was hard-coded as `border-sky-500/40 bg-sky-500/12 text-sky-600 dark:text-sky-400` and duplicated across the sidebar, top bar, settings, mobile drawer, bottom nav, command palette and resize handle. | Fixed: one token (`nx-accent`) that adapts per theme, so the `dark:` duplicates are gone |
| 7 | Low (maintainability) | `.md-body` hard-coded dark colours and repeated every rule in a `html:not(.dark)` override block. The shimmer utilities did the same. | Fixed: both are driven by tokens, and the override blocks are deleted |
| 8 | Low (dead code) | Eleven `voice-aura-*` rainbow gradients, `voice-bar-animate`, `dc-gradient-*` and `dc-shadow-*` existed in CSS, but no component renders them (`voice-state.ts` only names the aura classes). | Removed from CSS. The `auraClass` strings in `voice-state.ts` are kept (API/test surface) |
| 9 | Low | `themeColor` / manifest colours did not match the new background. | Fixed |

Not app defects: the blue dot at bottom-right in the screenshots is a `<settings-manager>` element injected by the host Edge browser, not by Nexus.

## Design-system decisions

- **Graphite & Silver.** Dark mode uses near-neutral charcoal surfaces (`220 8% 7.5%` background, `220 7% 10.5%` cards) with silver text. Light mode uses porcelain (`220 14% 97.5%`) with graphite text. The old palette was tinted blue throughout; hue saturation is now kept at about 6–14% so the identity comes from tone, not colour.
- **Monochrome primary.** Primary actions are silver on graphite in dark mode and graphite on porcelain in light mode, for example "Run Team Cycle", "Approve & Hire" and the active nav. This replaces the generic cobalt-blue SaaS button.
- **One Eva signal accent.** A restrained ice-blue (`--nx-accent`: dark `212 80% 70%`, light `214 72% 46%`) is reserved for live state, selection, links and the focus ring. Status colours (green/amber/red) are kept for meaning only.
- **Tokens.** Tailwind v4 `@theme` exposes the `nx-accent`, `nx-surface`, `nx-card`, `nx-border`, `nx-green`, `nx-amber` and `nx-red` utilities. Opacity modifiers such as `bg-nx-accent/12` work through Tailwind v4 colour-mix.
- **Motion.** Shimmer and pulse are kept as purposeful live-state signals. All looping motion collapses under reduced motion.
- **Eva's character, voice stage, GBrain graph and Android/Electron behaviour are unchanged.**

## Accessibility findings

- After the fixes, the automated scan finds 0 unnamed interactive controls and 0 off-screen controls on all 12 views × 3 viewports (dark run), with 0 uncaught page errors.
- The focus ring uses `--ring`, the Eva accent, with a 2px outline and 2px offset in both themes.
- Contrast was estimated from token lightness, not with a contrast tool. Muted text on the background is about 7:1 in dark (`64%` on `7.5%`) and about 7:1 in light (`39%` on `97.5%`). Primary text on the primary fill is high contrast in both themes.
- Remaining: many views still use 10–11px monospace micro-labels, and these are harder to read. Raising them is a separate typographic pass.

## Changes implemented (files)

- `src/app/globals.css`: new tokens; `dc-*` renamed to `nx-*`; token-driven `.md-body` and shimmer; duplicate light overrides and dead aura CSS removed; global reduced-motion rule.
- `src/components/agent/{sidebar,os-top-bar,mobile-nav-drawer,material-bottom-nav,command-palette,settings-modal}.tsx`, `src/app/page.tsx`: selected/active state uses `nx-accent`.
- `src/components/agent/terminal-panel.tsx`: class rename `dc-*` → `nx-*`.
- `src/components/agent/permission-popup.tsx`: no-wrap decision buttons. The grant logic is untouched.
- `src/components/agent/company-hq-view.tsx`: the header actions wrap on mobile.
- `src/components/agent/graph-section.tsx`: accessible name on the refresh button.
- `src/app/layout.tsx`, `src/app/manifest.ts`: theme colours.
- `scripts/ui-audit-screenshots.mjs`: new, a repeatable audit capture.
- `.gitignore`: ignores `.ui-audit/`.

## Test results (run on this machine, Node 26.12.1, Windows 11)

| Check | Result |
|-------|--------|
| `npm run typecheck` | pass (exit 0) |
| `npm run lint` | pass (exit 0) |
| `npm run test:security` | pass: 19/19 (node --test) + 61/61 (tsx) |
| `node --import tsx --test src/lib/agent/voice-state.test.ts` | pass: 4/4 |
| `npm run build` | pass (exit 0). The 15 Turbopack "dynamic filesystem access" warnings are pre-existing and come from server code this change does not touch |
| Playwright capture (desktop, tablet, mobile × dark, light) | 87 screenshots, 0 page errors, 0 unnamed controls, 0 off-screen controls |

## NOT VERIFIED

- The Windows Electron desktop shell (`npm run desktop`): window chrome, title bar and the media-permission prompts were not run.
- The Android APK / WebView on a physical device: safe areas, back gesture, haptics and the foreground voice service. Only the mobile viewport in a desktop browser was tested.
- Live voice (mic/camera), and the screen-share and Live Browser split panels in an active session.
- Contrast was not measured with an automated contrast tool (axe is not installed).

## Remaining issues (recommended next passes)

1. About 445 hard-coded hue utilities (`sky-*`, `violet-*`, `emerald-*` and others) remain inside feature views such as `company-hq-view`, `org-view`, `marketplace-view` and `gbrain-graph`. Light mode depends on the `html:not(.dark) …` compatibility shims in `globals.css`, which remap those classes. Migrate them view by view to tokens, then delete the shims.
2. Light-mode cards in Marketplace/Plugins pick up the grey `bg-black/…` shim, so they look slightly muddy. This is fixed by item 1.
3. The 10–11px monospace micro-labels need a typographic scale pass (minimum about 11px, sans for prose metadata).
4. `tailwind.config.ts` is a leftover v3 config with wrong `content` paths. Tailwind v4 ignores it, and it should be removed once confirmed unused by `components.json` tooling.
5. The permission popup can cover the bottom composer and Eva's mic on phones. This is deliberate for security prompts, but a bottom-sheet variant with a drag handle would fit mobile better.
