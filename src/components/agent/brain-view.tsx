'use client'

import { useRef, useState } from 'react'
import {
  Brain as BrainIcon,
  Cable,
  Check,
  ChevronDown,
  Cpu,
  Download,
  FolderSearch,
  GraduationCap,
  Layers,
  Loader2,
  Moon,
  Plus,
  Puzzle,
  Server,
  Share2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useApp } from '@/lib/agent/store'
import { cn } from '@/lib/utils'
import { api, type BrainCapabilityGroup, type PortableBrainBundleDTO } from '@/lib/agent/client'
import { KnowledgeGraphSection } from '@/components/agent/graph-section'
import { GBrainGraphButton } from '@/components/agent/gbrain-graph'
import { useEvaControl } from '@/lib/agent/eva-control-store'
import { useToast } from '@/hooks/use-toast'

const GROUP_ICONS: Record<BrainCapabilityGroup['key'], typeof Wrench> = {
  tools: Wrench,
  skills: Sparkles,
  plugins: Puzzle,
  mcps: Server,
  memory: BrainIcon,
}

function CapabilityGroupCard({ group, brainOn }: { group: BrainCapabilityGroup; brainOn: boolean }) {
  const [open, setOpen] = useState(false)
  const Icon = GROUP_ICONS[group.key]
  return (
    <div className="overflow-hidden rounded-xl border border-foreground/8 bg-foreground/2">
      <button
        onClick={() => group.items.length > 0 && setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          'flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors',
          group.items.length > 0 && 'hover:bg-foreground/3'
        )}
      >
        <div
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors',
            brainOn
              ? 'border-foreground/10 bg-foreground/5 text-foreground/85'
              : 'border-foreground/8 bg-transparent text-muted-foreground'
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-ui font-medium">{group.label}</span>
            <span className="font-mono text-micro text-muted-foreground">{group.count}</span>
          </div>
          <p className="mt-0.5 line-clamp-1 text-micro text-muted-foreground">{group.description}</p>
        </div>
        {group.items.length > 0 && (
          <ChevronDown
            className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          />
        )}
      </button>
      {open && group.items.length > 0 && (
        <ul className="divide-y divide-foreground/8 border-t border-foreground/8">
          {group.items.slice(0, 40).map((item) => (
            <li key={item.slug} className="px-4 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-xs text-foreground">{item.name}</span>
                <span className="font-mono text-micro text-muted-foreground">{item.slug}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-micro leading-snug text-muted-foreground">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function BrainView() {
  const { toast } = useToast()
  const {
    brain,
    toggleBrain,
    setBrainPrefs,
    runDream,
    memories,
    runCoachReview,
    teachBrain,
    refreshBrain,
    refreshMemories,
    refreshSkills,
  } = useApp()
  const [busy, setBusy] = useState(false)
  const [dreamBusy, setDreamBusy] = useState(false)
  const [dreamReport, setDreamReport] = useState<{ summary: string; mergedCount: number; before: number; after: number } | null>(null)
  const [coachBusy, setCoachBusy] = useState(false)
  const [coachReport, setCoachReport] = useState<{ lessons: number; summary: string } | null>(null)
  const [teachText, setTeachText] = useState('')
  const [teachBusy, setTeachBusy] = useState(false)
  const [taught, setTaught] = useState<{ content: string; entities: number } | null>(null)
  const setGbrainGraphOpen = useEvaControl((s) => s.setGbrainGraphOpen)
  const openSplit = useEvaControl((s) => s.openSplit)
  const activePackNames = useEvaControl((s) => s.activePackNames)
  const brainTracesCount = useEvaControl((s) => s.brainTraces.length)
  const [indexBusy, setIndexBusy] = useState(false)
  const [indexSummary, setIndexSummary] = useState<string | null>(null)
  const [portableBusy, setPortableBusy] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)

  const connected = brain?.connected ?? true
  const prefs = brain?.appPrefs

  const onToggle = async () => {
    setBusy(true)
    try {
      await toggleBrain(!connected)
    } finally {
      setBusy(false)
    }
  }

  const onPrefs = async (patch: { tone?: 'concise' | 'balanced' | 'thorough'; missionVerbosity?: 'brief' | 'balanced' | 'detailed'; autoDream?: boolean }) => {
    await setBrainPrefs(patch)
  }

  const onCoachReview = async () => {
    setCoachBusy(true)
    setCoachReport(null)
    try {
      const r = await runCoachReview()
      if (r) setCoachReport(r)
    } finally {
      setCoachBusy(false)
    }
  }

  const onTeach = async () => {
    const fact = teachText.trim()
    if (!fact) return
    setTeachBusy(true)
    setTaught(null)
    try {
      const r = await teachBrain(fact)
      if (r) {
        setTaught(r)
        setTeachText('')
      }
    } finally {
      setTeachBusy(false)
    }
  }

  const onDream = async () => {
    setDreamBusy(true)
    setDreamReport(null)
    try {
      const r = await runDream()
      if (r) setDreamReport(r)
    } finally {
      setDreamBusy(false)
    }
  }

  const onIndexProject = async () => {
    setIndexBusy(true)
    setIndexSummary(null)
    try {
      const res = await api.brainIndexProject()
      const scan = res.projectIndex.scan
      setIndexSummary(
        `Indexed ${scan.name} (${scan.framework}, ${scan.apiRoutes.length} routes, ${scan.prismaModels.length} models) — ${res.projectIndex.memoriesSaved} architectural facts stored.`
      )
      await Promise.all([refreshBrain(), refreshMemories()])
      toast({ title: 'Project indexed into brain' })
    } catch (e) {
      toast({
        title: 'Project scan failed',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      })
    } finally {
      setIndexBusy(false)
    }
  }

  const onExportPortable = async () => {
    setPortableBusy(true)
    try {
      const { bundle } = await api.brainExportPortable()
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `nexus-portable-brain-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      toast({
        title: 'Portable brain exported',
        description: `${bundle.memories.length} memories and ${bundle.skills.length} skills packaged.`,
      })
    } catch (e) {
      toast({
        title: 'Export failed',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      })
    } finally {
      setPortableBusy(false)
    }
  }

  const onImportPortable = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPortableBusy(true)
    try {
      const raw = await file.text()
      const parsed = JSON.parse(raw) as PortableBrainBundleDTO
      const res = await api.brainImportPortable(parsed)
      await Promise.all([refreshBrain(), refreshMemories(), refreshSkills()])
      toast({
        title: 'Portable brain imported',
        description: `Imported ${res.imported.memories} memories and ${res.imported.skills} skills.`,
      })
    } catch (err) {
      toast({
        title: 'Import failed',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      })
    } finally {
      setPortableBusy(false)
    }
  }

  return (
    <div className="nice-scroll h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        {/* header */}
        <div className="flex items-center gap-2.5">
          <BrainIcon className="h-4.5 w-4.5 text-muted-foreground" />
          <h1 className="text-sm font-semibold tracking-tight">Brain</h1>
          <span className="terminal-label ml-1 text-micro text-muted-foreground">
            the smart overlay · two-brain architecture
          </span>
        </div>

        {/* ---- hero: the brain chip ---- */}
        <section
          className={cn(
            'relative mt-4 overflow-hidden rounded-2xl border transition-colors',
            connected
              ? 'border-foreground/9 bg-foreground/3'
              : 'border-warning/20 bg-warning/3'
          )}
        >
          {connected && <div className="shimmer-line absolute inset-x-0 top-0 h-0.5" />}
          {!connected && <div className="absolute inset-x-0 top-0 h-0.5 bg-warning/30" />}
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
            {/* brain visual */}
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  'relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border transition-all duration-500',
                  connected
                    ? 'border-foreground/15 bg-foreground/5 shimmer-ring'
                    : 'border-foreground/8 bg-nx-deep/50'
                )}
              >
                <BrainIcon
                  className={cn(
                    'h-8 w-8 transition-colors duration-500',
                    connected ? 'shimmer-text' : 'text-muted-foreground'
                  )}
                />
                <span
                  className={cn(
                    'absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-background transition-colors',
                    connected ? 'bg-success pulse-dot glow-dot' : 'bg-muted-foreground'
                  )}
                />
              </div>
              <div className="sm:hidden">
                <BrainStatusText connected={connected} personality={brain?.personality} />
              </div>
            </div>

            {/* status + summary */}
            <div className="min-w-0 flex-1">
              <div className="hidden sm:block">
                <BrainStatusText connected={connected} personality={brain?.personality} />
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {connected
                  ? brain?.summary ?? 'Loading capability inventory…'
                  : 'Overlay paused — the app\'s own spine brain keeps routing, planning, tools and memory running like a normal agent app. You only lose the extras: recall citations, graph intelligence, dreams and app directives.'}
              </p>
              {brain?.llm && (
                <p className="mt-2 font-mono text-micro text-muted-foreground">
                  LLM: <span className={brain.llm.configured ? 'text-success' : 'text-warning'}>{brain.llm.provider}</span>
                  {brain.llm.model ? ` · ${brain.llm.model}` : ''}
                  {!brain.llm.configured && ' — add GEMINI_API_KEY in Settings > Secrets to run'}
                </p>
              )}
            </div>

            {/* master toggle */}
            <div className="flex shrink-0 items-center gap-3 self-start sm:self-center">
              <div className="text-right">
                <div className="terminal-label text-micro text-muted-foreground">
                  {connected ? 'disconnect' : 'connect'}
                </div>
                <div className={cn('text-micro font-medium', connected ? 'text-success' : 'text-warning')}>
                  {busy ? 'switching…' : connected ? 'overlay brain' : 'overlay brain'}
                </div>
              </div>
              <Switch
                checked={connected}
                disabled={busy}
                onCheckedChange={() => void onToggle()}
                aria-label={connected ? 'Disconnect brain' : 'Connect brain'}
                className="data-[state=checked]:bg-success/70 data-[state=unchecked]:bg-secondary"
              />
            </div>
          </div>

          {/* disconnected notice — honest, not scary */}
          {!connected && (
            <div className="flex flex-wrap items-center gap-2.5 border-t border-warning/15 bg-warning/4 px-5 py-3">
              <Cpu className="h-3.5 w-3.5 shrink-0 text-warning" />
              <p className="min-w-0 flex-1 text-xs text-warning">
                Spine brain active — the app still answers and runs missions with the LLM. Reconnect for the smart overlay.
              </p>
              <Button
                size="sm"
                className="h-7 gap-1.5 rounded-lg px-2.5 text-micro"
                disabled={busy}
                onClick={() => void onToggle()}
              >
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Zap className="h-3 w-3" />}
                Connect overlay
              </Button>
            </div>
          )}
        </section>

        {/* ---- project intelligence & portable brain ---- */}
        <section className="mt-7 rounded-2xl border border-foreground/8 bg-foreground/2 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <FolderSearch className="h-3.5 w-3.5 text-warning" />
                <h2 className="text-ui font-semibold">Project intelligence &amp; portable brain</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Scan your codebase architecture into episodic memory or export/import the self-contained brain bundle across apps.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 border-foreground/10 bg-nx-deep/50 px-2.5 text-micro"
                disabled={indexBusy}
                onClick={() => void onIndexProject()}
              >
                {indexBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <FolderSearch className="h-3 w-3" />}
                Index Project
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 border-foreground/10 bg-nx-deep/50 px-2.5 text-micro"
                disabled={portableBusy}
                onClick={() => void onExportPortable()}
              >
                <Download className="h-3 w-3" />
                Export Brain
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 border-foreground/10 bg-nx-deep/50 px-2.5 text-micro"
                disabled={portableBusy}
                onClick={() => importRef.current?.click()}
              >
                <Upload className="h-3 w-3" />
                Import Bundle
              </Button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => void onImportPortable(e)}
              />
            </div>
          </div>
          {indexSummary && (
            <p className="mt-3 rounded-lg border border-warning/20 bg-warning/5 px-3 py-2 text-xs text-warning">
              {indexSummary}
            </p>
          )}
        </section>

        {/* ---- app control: the brain's levers over the whole app ---- */}
        <section className={cn('mt-7 rounded-2xl border p-5 transition-colors', connected ? 'border-foreground/8 bg-foreground/2' : 'border-foreground/8 bg-foreground/1 opacity-70')}>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className={cn('h-3.5 w-3.5', connected ? 'text-info' : 'text-muted-foreground')} />
            <h2 className="text-ui font-semibold">App control</h2>
            <span className="text-micro text-muted-foreground">
              — the levers the connected brain holds over the whole app
            </span>
          </div>

          <div className="mt-3.5 grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-foreground">Chat tone</div>
                <p className="text-micro text-muted-foreground">how every streamed chat answer is written</p>
              </div>
              <div className="flex overflow-hidden rounded-lg border border-foreground/10">
                {(['concise', 'balanced', 'thorough'] as const).map((t) => (
                  <button
                    key={t}
                    disabled={!connected || !prefs}
                    onClick={() => void onPrefs({ tone: t })}
                    className={cn(
                      'px-3 py-1.5 font-mono text-micro transition-colors disabled:cursor-not-allowed',
                      prefs?.tone === t
                        ? 'bg-info/15 text-info'
                        : 'text-muted-foreground hover:bg-foreground/4 hover:text-foreground'
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-foreground">Mission verbosity</div>
                <p className="text-micro text-muted-foreground">how detailed mission reports are</p>
              </div>
              <div className="flex overflow-hidden rounded-lg border border-foreground/10">
                {(['brief', 'balanced', 'detailed'] as const).map((v) => (
                  <button
                    key={v}
                    disabled={!connected || !prefs}
                    onClick={() => void onPrefs({ missionVerbosity: v })}
                    className={cn(
                      'px-3 py-1.5 font-mono text-micro transition-colors disabled:cursor-not-allowed',
                      prefs?.missionVerbosity === v
                        ? 'bg-info/15 text-info'
                        : 'text-muted-foreground hover:bg-foreground/4 hover:text-foreground'
                    )}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-foreground/8 pt-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-foreground">Auto-dream</div>
                <p className="text-micro text-muted-foreground">memory consolidation may run by itself when enough new memories pile up</p>
              </div>
              <Switch
                checked={prefs?.autoDream ?? true}
                disabled={!connected || !prefs}
                onCheckedChange={(v) => void onPrefs({ autoDream: v })}
                aria-label="Toggle auto-dream"
                className="data-[state=checked]:bg-eva/70 data-[state=unchecked]:bg-secondary"
              />
            </div>
          </div>
          {!connected && (
            <p className="mt-3 text-micro text-muted-foreground">
              Connect the brain to issue directives — while it&apos;s away the app uses its default behavior.
            </p>
          )}
        </section>

        {/* ---- capability inventory ---- */}
        <section className="mt-7">
          <div className="mb-3 flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
            <h2 className="text-ui font-semibold">Capability inventory</h2>
            <span className="text-micro text-muted-foreground">
              — installed in the body; the overlay brain surfaces them smartly while connected
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(brain?.inventory ?? []).map((group) => (
              <CapabilityGroupCard key={group.key} group={group} brainOn={connected} />
            ))}
            {!brain && (
              <div className="flex h-24 items-center justify-center rounded-xl border border-foreground/8">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            )}
          </div>
        </section>

        {/* ---- dream cycle (gbrain-inspired memory consolidation) ---- */}
        <section className="mt-7 rounded-2xl border border-foreground/8 bg-foreground/2 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Moon className={cn('h-3.5 w-3.5', connected ? 'text-eva' : 'text-muted-foreground')} />
            <h2 className="text-ui font-semibold">Dream cycle</h2>
            <span className="text-micro text-muted-foreground">
              — the brain sleeps on its memories: merges duplicates, senses relations, distills insights
            </span>
            <span className="flex-1" />
            <Button
              size="sm"
              className="h-7 gap-1.5 rounded-lg px-2.5 text-micro"
              disabled={dreamBusy || !connected || memories.length === 0}
              onClick={() => void onDream()}
            >
              {dreamBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Moon className="h-3 w-3" />}
              {dreamBusy ? 'dreaming…' : 'Run dream cycle'}
            </Button>
          </div>

          {dreamReport ? (
            <div className="mt-3 rounded-lg border border-eva/20 bg-eva/5 px-3.5 py-3">
              <p className="text-xs leading-relaxed text-eva">{dreamReport.summary}</p>
              <div className="mt-2 flex flex-wrap gap-3 font-mono text-micro text-eva">
                <span>memories: {dreamReport.before} → {dreamReport.after}</span>
                <span>duplicates folded: {dreamReport.mergedCount}</span>
              </div>
            </div>
          ) : brain?.lastDream ? (
            <div className="mt-3 rounded-lg border border-foreground/8 bg-nx-deep/50 px-3.5 py-3">
              <p className="text-xs leading-relaxed text-foreground/85">{brain.lastDream.summary}</p>
              <p className="mt-1.5 font-mono text-micro text-muted-foreground">
                last dream · {new Date(brain.lastDream.createdAt).toLocaleString()} · {brain.lastDream.totalMemories} memories reviewed
              </p>
            </div>
          ) : (
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              The brain has never dreamed. Running a cycle consolidates {memories.length} memor
              {memories.length === 1 ? 'y' : 'ies'} — near-duplicates are folded together, latent relations are
              sensed for the knowledge graph, and the oldest memories are distilled into compact insights.
            </p>
          )}
        </section>

        {/* ---- the coach ---- */}
        <section className={cn('mt-7 rounded-2xl border p-5 transition-colors', connected ? 'border-foreground/8 bg-foreground/2' : 'border-foreground/8 bg-foreground/1 opacity-70')}>
          <div className="flex flex-wrap items-center gap-2">
            <GraduationCap className={cn('h-3.5 w-3.5', connected ? 'text-info' : 'text-muted-foreground')} />
            <h2 className="text-ui font-semibold">The coach</h2>
            <span className="text-micro text-muted-foreground">
              — a teacher inside the brain: reviews every mission, stores lessons, re-teaches them when a similar task returns
            </span>
            <span className="flex-1" />
            <Button
              size="sm"
              className="h-7 gap-1.5 rounded-lg px-2.5 text-micro"
              disabled={coachBusy || !connected}
              onClick={() => void onCoachReview()}
            >
              {coachBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <GraduationCap className="h-3 w-3" />}
              {coachBusy ? 'reviewing…' : 'Review last mission'}
            </Button>
          </div>

          {coachReport ? (
            <div className="mt-3 rounded-lg border border-info/20 bg-info/5 px-3.5 py-3">
              <p className="text-xs leading-relaxed text-info">{coachReport.summary}</p>
              <p className="mt-1.5 font-mono text-micro text-info">
                {coachReport.lessons} new lesson{coachReport.lessons === 1 ? '' : 's'} stored
              </p>
            </div>
          ) : null}

          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.coach?.lessons ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">lessons learned</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{Math.round((brain?.coach?.avgWeight ?? 0) * 100)}%</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">avg credibility</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.refine?.rewrites ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">prompts refined</div>
            </div>
          </div>

          {(brain?.coach?.topLessons ?? []).length > 0 && (
            <div className="mt-2.5 space-y-1.5">
              {brain!.coach!.topLessons!.map((l, i) => (
                <div key={i} className="flex items-start gap-2 rounded-lg border border-foreground/8 bg-nx-deep/50 px-3 py-2">
                  <span className="mt-0.5 font-mono text-micro text-info">L{i + 1}</span>
                  <span className="min-w-0 flex-1 text-xs leading-snug text-foreground/85">{l.content}</span>
                  <span className="shrink-0 font-mono text-micro text-muted-foreground">
                    w={l.weight}{l.timesUsed > 0 ? ` · ${l.timesUsed}×` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* teach the brain */}
          <div className="mt-3.5 border-t border-foreground/8 pt-3.5">
            <div className="terminal-label text-micro text-muted-foreground">teach the brain — it stores this as a high-salience fact and indexes it in the graph</div>
            <div className="mt-2 flex gap-2">
              <input
                value={teachText}
                onChange={(e) => setTeachText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void onTeach()
                }}
                placeholder="e.g. remember that I prefer concise answers with code examples"
                disabled={!connected || teachBusy}
                className="h-8 min-w-0 flex-1 rounded-lg border border-foreground/9 bg-nx-deep/50 px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground/25 focus:outline-none disabled:opacity-50"
              />
              <Button
                size="sm"
                className="h-8 gap-1.5 rounded-lg px-3 text-xs"
                disabled={!connected || teachBusy || teachText.trim().length < 4}
                onClick={() => void onTeach()}
              >
                {teachBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                Teach
              </Button>
            </div>
            {taught && (
              <p className="mt-2 text-xs text-success">
                Learned: “{taught.content}” — {taught.entities} entities linked in the memory graph.
              </p>
            )}
          </div>
        </section>

        {/* ---- graph memory ---- */}
        <section className={cn('mt-7 rounded-2xl border p-5 transition-colors', connected ? 'border-foreground/8 bg-foreground/2' : 'border-foreground/8 bg-foreground/1 opacity-70')}>
          <div className="flex flex-wrap items-center gap-2">
            <Share2 className={cn('h-3.5 w-3.5', connected ? 'text-success' : 'text-muted-foreground')} />
            <h2 className="text-ui font-semibold">Graph memory</h2>
            <span className="text-micro text-muted-foreground">
              — all memory as an entity graph: recall walks it (Personalized PageRank) and only the activated slice ever enters a prompt
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => setGbrainGraphOpen(true, 'audit')}
              >
                <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                <span>Truth Audit</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => setGbrainGraphOpen(true, 'packs')}
              >
                <Layers className="h-3.5 w-3.5 text-info" />
                <span>
                  {activePackNames.length > 0 ? `Packs (${activePackNames.length})` : 'Context Packs'}
                </span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 text-xs"
                onClick={() => openSplit('self_heal', 'Self-Heal Studio')}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
                <span>Self-Heal</span>
              </Button>
              <GBrainGraphButton onClick={() => setGbrainGraphOpen(true)} />
            </span>
          </div>
          {(activePackNames.length > 0 || brainTracesCount > 0) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-micro text-muted-foreground">
              {activePackNames.length > 0 && (
                <span>
                  Active packs:{' '}
                  <span className="text-info">{activePackNames.join(', ')}</span>
                </span>
              )}
              {activePackNames.length > 0 && brainTracesCount > 0 && <span>·</span>}
              {brainTracesCount > 0 && (
                <span>{brainTracesCount} live working-memory trace events recorded</span>
              )}
            </div>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.graphMemory?.entities ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">entities</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.graphMemory?.edges ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">typed edges</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.graphMemory?.extracted ?? 0}<span className="text-micro text-muted-foreground">/{brain?.graphMemory?.inferred ?? 0}</span></div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">extracted / inferred</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.graphMemory?.indexedMemories ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">memories indexed</div>
            </div>
          </div>

          {(brain?.graphMemory?.hubEntities ?? []).length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="terminal-label text-micro text-muted-foreground">hub entities:</span>
              {brain!.graphMemory!.hubEntities!.map((h) => (
                <span key={h.name} className="rounded border border-foreground/8 bg-foreground/3 px-2 py-0.5 font-mono text-micro text-foreground/85">
                  {h.name} <span className="text-muted-foreground">×{h.degree}</span>
                </span>
              ))}
            </div>
          )}
          <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
            Every saved memory is parsed into entities and typed triples (deterministic, zero LLM cost). Recall seeds the graph
            with your query's entities and lets activation spread — multi-hop connections surface in one computation, under a
            strict token budget. Ask “take me down the rabbit hole about X” to explore surprising cross-links.
          </p>
        </section>

        {/* ---- token economy: context cache ---- */}
        <section className={cn('mt-7 rounded-2xl border p-5 transition-colors', connected ? 'border-foreground/8 bg-foreground/2' : 'border-foreground/8 bg-foreground/1 opacity-70')}>
          <div className="flex items-center gap-2">
            <Zap className={cn('h-3.5 w-3.5', connected ? 'text-warning' : 'text-muted-foreground')} />
            <h2 className="text-ui font-semibold">Token economy</h2>
            <span className="text-micro text-muted-foreground">
              — context cache + prompt refinement + budgeted recall keep the brain's token burn low
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{Math.round((brain?.cache?.hitRate ?? 0) * 100)}%</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">route cache hit rate</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.cache?.hits ?? 0}<span className="text-micro text-muted-foreground">/{(brain?.cache?.hits ?? 0) + (brain?.cache?.misses ?? 0)}</span></div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">hits / total routes</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">~{brain?.cache?.estTokensSaved ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">tokens never sent</div>
            </div>
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3">
              <div className="font-mono text-lg font-semibold text-foreground">{brain?.refine?.rewrites ?? 0}</div>
              <div className="terminal-label mt-0.5 text-micro text-muted-foreground">follow-ups rewritten</div>
            </div>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
            Identical routing decisions are served from an in-memory cache (LLM never called again); follow-up questions are
            rewritten into standalone queries once, then reused; graph recall only ever reads the activated slice of memory.
          </p>
        </section>

        {/* ---- knowledge graph ---- */}
        <KnowledgeGraphSection />

        {/* ---- how the two-brain architecture works ---- */}
        <section className="mt-7 rounded-2xl border border-foreground/8 bg-foreground/2 p-5">
          <div className="flex items-center gap-2">
            <Cable className="h-3.5 w-3.5 text-muted-foreground" />
            <h2 className="text-ui font-semibold">Two brains, one app</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            This app deliberately runs with two brains. The <b className="text-foreground">spine</b> is the app
            itself — the standard agent loop (LLM routing, planning, tools, memory) that every normal agent
            app has, and it is always on. The{' '}
            <b className="text-foreground">NEXUS brain</b> is a pluggable overlay in a self-contained{' '}
            <code className="rounded border border-foreground/8 bg-foreground/5 px-1.5 py-0.5 font-mono text-micro text-foreground/85">
              brain/
            </code>{' '}
            folder with zero app-specific imports — a spirit you plug in to make the same app smarter.
          </p>

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-foreground/8 bg-nx-deep/50 p-3.5">
              <div className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold text-foreground">Spine brain</span>
                <span className="ml-auto rounded border border-success/25 bg-success/10 px-1.5 py-0.5 font-mono text-micro text-success">always on</span>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                <li>LLM routing — chat answers or missions</li>
                <li>Planning, tools, skills, plugins, MCPs</li>
                <li>Memory that persists across sessions</li>
                <li>Runs with or without the overlay</li>
              </ul>
            </div>
            <div className={cn('rounded-xl border p-3.5 transition-colors', connected ? 'border-success/20 bg-success/4' : 'border-foreground/8 bg-nx-deep/50')}>
              <div className="flex items-center gap-2">
                <BrainIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold text-foreground">NEXUS overlay</span>
                <span className={cn('ml-auto rounded border px-1.5 py-0.5 font-mono text-micro', connected ? 'border-success/25 bg-success/10 text-success' : 'border-warning/25 bg-warning/10 text-warning')}>
                  {connected ? 'connected' : 'paused'}
                </span>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                <li>Reflex routing + brain-first recall with citations</li>
                <li>Knowledge graph, dream cycles, follow-up chips</li>
                <li>Injects brain context into mission plans</li>
                <li>App directives — tone, verbosity, auto-dream</li>
              </ul>
            </div>
          </div>

          <ul className="mt-3.5 space-y-1.5">
            {[
              'Disconnecting never disables the spine — the app keeps working like a normal LLM agent app, it just loses the overlay extras.',
              'Capabilities are never deleted — skills, tools, plugins and MCPs stay installed while the overlay is away.',
              'Portable — copy the brain/ folder into any TypeScript app, implement BrainHost, and that app gains a second brain.',
              'Ideas credited with love: gbrain (cited synthesis, dream cycles, brain-drives-body), graphify (edge provenance, graph reports), HippoRAG (Personalized PageRank recall), Generative Agents (recency × importance × relevance) and Reflexion (the coach).',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2 text-xs text-foreground/85">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="leading-snug">{line}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-foreground/8 pt-3.5 font-mono text-micro text-muted-foreground">
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/index.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/core/gate.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/core/cognition.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/core/coach.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/core/memory-graph.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/core/cache.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/core/refine.ts</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/gbrain/* (gbrain port)</span>
            <span className="rounded border border-foreground/8 bg-nx-deep/50 px-2 py-1">brain/manifest.json</span>
          </div>
        </section>
      </div>
    </div>
  )
}

function BrainStatusText({ connected, personality }: { connected: boolean; personality?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          'terminal-label rounded px-1.5 py-0.5 text-micro',
          connected
            ? 'border border-success/25 bg-success/10 text-success'
            : 'border border-warning/25 bg-warning/10 text-warning'
        )}
      >
        {connected ? 'overlay connected' : 'overlay paused'}
      </span>
      <span className="text-[15px] font-semibold tracking-tight">
        {personality ?? 'NEXUS'} <span className="text-muted-foreground font-normal">Brain</span>
      </span>
    </div>
  )
}
