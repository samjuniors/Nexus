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

Phase 2 (below) resolves items 1–3.

---

# Phase 2 — Design System Completion (2026-12-01)

Branch: `feat/ui-design-system-phase2`, stacked on `feat/ui-ux-audit-polish` @ `62693d5` (PR #4), which is stacked on PR #3 @ `3923f1e`.

- PR #4 has no CI run, because the workflow only triggers on PRs into `main`.
- PR #3's CI fails in two host-executor tests on the Linux runner: "executes real shell/PowerShell script on local host" and "blocks Windows shell escapes…". Those tests pass locally on Windows, and they are outside this UI scope.

No API, database schema, permission/security logic or Nerve Core changes.

## What changed

### 1. Semantic status tokens instead of hard-coded hues
New Tailwind v4 colours, defined separately for each theme in `globals.css`:

| Token | Meaning | Light | Dark |
|-------|---------|-------|------|
| `info` (= `nx-accent`) | live, selected, links, focus | `216 76% 40%` | `212 80% 70%` |
| `success` | done, connected, approved | `158 74% 22%` | `158 50% 56%` |
| `warning` | pending approval, budget, caution | `28 94% 26%` | `38 84% 62%` |
| `danger` | failed, deny, destructive | `0 72% 40%` | `0 72% 68%` |
| `eva` | reasoning, inferred, Eva persona | `262 56% 50%` | `262 80% 78%` |
| `status-foreground` | text on a solid status fill | white | graphite |
| `scrim` | modal / sheet overlay | graphite 45% | near-black 70% |

The light values were tuned until axe reported no AA contrast failures for status text on its own tinted chip (`bg-*/10–18`).

A one-off codemod migrated every hard-coded hue utility in `src/components` and `src/app`:
- sky/blue/cyan → `info`
- emerald/green/teal → `success`
- amber/yellow/orange → `warning`
- red/rose → `danger`
- violet/indigo/purple → `eva`

Shades were mapped deliberately. Very dark (`*-900/950`) and pastel (`*-50/200`) tints become soft token tints. Solid fills stay solid, and their white text becomes `text-status-foreground`. Duplicated `dark:` variants that now equal the base utility were removed.

| Inventory (components + app) | Before | After |
|---|---|---|
| Hard-coded status-hue utilities (`sky/emerald/amber/red/violet/indigo/yellow/rose-*`) | **992** | **0** |
| Translucent neutral literals (`border-white/*`, `bg-white/*`, `bg-black/*`, `text-zinc-*`, `bg-zinc-*`) | ~900 | 22, all intentional: overlays on photos/video, switch thumbs, Google sign-in button |
| Light-mode compatibility shim rule groups (`html:not(.dark) …`) | 11 | **0** |

Neutral mapping:
- `border-white/x` → `border-foreground/x` and `bg-white/x` → `bg-foreground/x`. These are symmetric between themes: a light hairline in dark mode, a dark hairline in light mode.
- Dark insets `bg-black/15–60` → `bg-nx-deep/*`.
- Zinc text → `foreground`, `foreground/85` or `muted-foreground`.

Controls that sit on photos or video keep real black/white, because the media decides the background there.

SVG and d3 colours:
- In the GBrain graph, knowledge-graph section, mission progress bar, mission inspector and voice captions, the hex selection, flow, inferred and status colours (`#38bdf8`, `#a78bfa`, `#10b981`, `#ef4444`, slate) now use `hsl(var(--nx-*))` and `var(--muted-foreground)`.
- `MISSION_STATUS_META` (`src/lib/agent/gbrain-mission-graph.ts`) uses the same tokens; its 8 tests pass.

Intentionally kept:
- The categorical data palettes. GBrain node types (`graph-section.tsx` `TYPE_COLORS`), GBrain categories and Eva emotions each need more distinct hues than five status tokens. Their library files already define light and dark text classes.
- The Google "G" logo colours.
- The window dots on code blocks.

### 2. Compatibility styling removed
The 11 `html:not(.dark)` shim rule groups in `globals.css` are deleted. They remapped dark-only utilities such as `.bg-black/20`, `.text-zinc-300`, `.text-sky-300` and `svg text` in light mode. Both themes now come directly from tokens. The `svg text` shim had also been overriding graph label fills; those now render as authored.

### 3. Marketplace and catalogue views
Catalogue cards in Marketplace, Plugins, MCP Servers, Memory and Automations were grey insets (`bg-black/20`, remapped to grey in light mode). They are now real card surfaces: `bg-card` and `border-border`. That means white cards on porcelain in light mode and raised graphite in dark mode. Chips and metadata follow the new type scale and contrast fixes.

### 4. Typography scale
New tokens: `text-micro` = 11px / 16px line height, the floor for metadata and mono labels, and `text-ui` = 13px / 20px.

| Size usage | Before | After |
|---|---|---|
| Sub-11px text (`8px`, `8.5px`, `9px`, `9.5px`, `10px`, `10.5px`) | 430 | **0** |
| `text-[11px]` | 350 | → `text-micro` (775 uses in total) |
| `11.5px` / `12px` | 136 | → `text-xs` |
| `12.5px` / `13px` / `13.5px` | 88 | → `text-ui` (88 uses) |
| Remaining arbitrary sizes | — | 7 display sizes ≥15px (Brain titles, voice stage), intentional |

Faded metadata (`text-muted-foreground/40–90`, `text-{status}/70–90`, and one `opacity-75` label) is now full-strength, because that fading was the largest source of AA failures. Information density is unchanged: no labels were removed, and the mono uppercase `terminal-label` style is kept at 11px.

**Bug found and fixed:** `tailwind-merge` (inside `cn()`) treated the new `text-micro` / `text-ui` sizes as colours. It silently dropped the real text colour, for example a primary button rendered silver-on-silver in Company HQ → Workstreams. `src/lib/utils.ts` now registers the sizes with `extendTailwindMerge`. The regression test is `src/lib/utils.test.ts`.

### 5. Other fixes
- Team & Org: `role="tablist"` wrapped a non-tab button, an axe *critical* `aria-required-children` violation. The tablist role moved to the inner group.
- Android & Mobile Control: the phone mock's clock and app titles used `text-white` on a now-themed screen, which was invisible in light mode. They now use `text-foreground`.
- Modal scrims (shadcn dialog, alert-dialog, sheet and drawer, plus the settings modal, command palette, bottom sheet, screen-awareness HUD and Google panel) use one `bg-scrim` token instead of a light surface in light mode.

## Verification method (extended `scripts/ui-audit-screenshots.mjs`)
- **axe-core 4.14.1**, injected from the copy already installed by `eslint-plugin-jsx-a11y` (no new dependency):
  - `cat.color` contrast on every view, feature state, split panel and settings tab, in both themes, on desktop and mobile;
  - a full `wcag2a/2aa/21aa/22aa` run on every desktop view (dark).
- **Feature states:**
  - Company HQ: Products & Sources, Departments & Org, Workstreams, Heartbeats & Budgets;
  - Marketplace: Official MCP, GitHub;
  - the GBrain graph overlay;
  - split panels: Reasoning Chain, Self-Heal Studio, Permissions Vault, Connected Computers, Android & Mobile Control;
  - settings tabs: Connect, Voice & Ear, Companion, Brain & Safety;
  - the mobile nav drawer;
  - the first-paint loading state.
- **Keyboard:** 40 Tab stops on the desktop workspace in each theme, checking that every focused element shows an outline or focus ring.
- **Reduced motion:** with `reducedMotion: 'reduce'`, it counts infinite animations still running on the Voice and Workspace screens.
- Screenshots are kept local and gitignored (public repo, local runtime data):
  - `.ui-audit/p2-before/`: 138 screenshots of PR #4's UI;
  - `.ui-audit/p2-after/`: 138 screenshots after this change.

## Results

| Check | Before (PR #4 UI) | After |
|---|---|---|
| WCAG AA `color-contrast` failing nodes — dark | 133 | **0** |
| WCAG AA `color-contrast` failing nodes — light | 258 | **0** |
| Other WCAG 2.2 A/AA violations (desktop, all views) | 1 critical (`aria-required-children`) | **0** |
| Focus stops without a visible indicator (40 per theme) | 0 | 0 |
| Infinite animations running under reduced motion | 0 | 0 |
| Unnamed controls / off-screen controls | 0 / 0 | 0 / 0 |
| Uncaught page errors | 0 | 0 |

axe also reports AAA `color-contrast-enhanced` (7:1) cases, mostly muted 11px metadata at 6.3–7.0:1. AAA was not the target, and these are left as information.

| Command | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm run test:security` | pass: 19/19 + 61/61 |
| `node --import tsx --test src/lib/agent/voice-state.test.ts src/lib/utils.test.ts` | pass: 6/6 |
| `npm run build` | pass (exit 0); the same 15 Turbopack "dynamic filesystem access" warnings as before, all in server code |

## NOT VERIFIED (physical devices / live sessions)
- **Windows Electron desktop app** (`npm run desktop`): window chrome, the media-permission prompts and the OS high-contrast mode.
- **Android APK / WebView on a physical phone**: safe areas, back gesture, haptics, foreground voice service and real touch targets. Only a 390×844 viewport in desktop Edge was tested.
- Live mic/camera/screen-share sessions, and a voice session in progress (the Eva Live bar, its listening and speaking states).
- Screen readers (NVDA, TalkBack). axe checks ARIA structure but not the spoken experience.
- The Next.js dev overlay shows "16 Issues" in both the before and after runs. It is pre-existing, dev-only and was not investigated here.

## Remaining issues
1. Some `bg-nx-deep/*` insets nested inside cards (Brain, Org, mission blocks) were kept as insets. Review whether any should be `bg-card` or `bg-muted`.
2. Categorical palettes (GBrain node types, Eva emotions) still use raw hex/Tailwind hues. A contrast-checked categorical `--chart-*` scale would complete the token story.
3. AAA (7:1) for 11px metadata would need muted text roughly 3–4% further from the background in each theme. Treat that as a product decision.
4. ~~PR #3's failing CI blocks this stack~~ Resolved: PR #3's CI is green (see the acceptance addendum).
5. At the 11px floor, the sidebar company subtitle ("All products · 3 pending") truncates at the 224px rail width. Consider dropping "All products" or wrapping it onto two lines.

---

# Acceptance addendum — synced stack (2026-12-01)

The stack was re-verified after synchronising `main` (`03ae685`) → #3 → #4 → #5. See `docs/HANDOFF_2026-12-01.md` for the security review and the full test matrix.

- **`main`'s new UI migrated** (`4bd7747`). The company locations map and the Google Workspace panel arrived after the Phase 2 migration. They now use the status tokens and `text-micro`. Two exceptions: the slate text in Google's InfoWindow, which Google always renders on white, and the Advanced Marker pin colours, which are a categorical palette.
- **Codex P2 on #4, fixed** (`4ef7dbb`). At 320px the three permission actions overlapped. Below 360px they now stack full-width. This was verified with a real `workspace_shell` request at 320×720 in both themes: three 254px-wide buttons, no overlap, no clipping, and Deny dismisses the popup.
- **Contrast** (`190443b`). The fresh dataset surfaced GBrain category counts dimmed with `opacity-70` (3.3–4.0:1). They are now full-strength.

Final audit (`.ui-audit/p5-final`, kept local; 138 screenshots on desktop, tablet and mobile in dark and light):

| Check | Result |
|---|---|
| AA `color-contrast` failing nodes, dark / light | 0 / 0 |
| Other WCAG 2.2 A/AA violations (desktop, all views) | 0 |
| Focus stops without a visible indicator (40 per theme) | 0 |
| Infinite animations under reduced motion | 0 |
| Unnamed controls / off-screen controls / page errors | 0 / 0 / 0 |

Still NOT VERIFIED: the Windows Electron app, the Android APK/WebView on a physical phone, live voice/camera sessions, and screen readers (NVDA, TalkBack).
