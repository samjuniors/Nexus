'use client'

import { useRef, useState } from 'react'
import {
  ArrowDown,
  Check,
  Download,
  FileJson,
  Loader2,
  PackageX,
  Puzzle,
  Store,
  Trash2,
  Zap,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { EmptyState, type EmptyStateGuideStep } from '@/components/agent/empty-state'
import { useApp } from '@/lib/agent/store'
import { pluginIcon } from '@/components/agent/icons'
import { api } from '@/lib/agent/client'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

const PLUGIN_GUIDE: EmptyStateGuideStep[] = [
  {
    title: 'Install from catalog',
    detail: 'Enable built-in capabilities below or import external manifests from GitHub and URLs.',
  },
  {
    title: 'Or author JSON',
    detail: 'Define custom LLM-powered or HTTP webhook plugins using the templates at the bottom.',
  },
  {
    title: 'Arm agent tools',
    detail: 'Every installed plugin automatically exposes a callable tool during agent missions.',
  },
]

const JSON_TEMPLATE = `{
  "name": "Sentiment Analyzer",
  "description": "Analyzes the sentiment of any text and returns a score with reasoning.",
  "icon": "sparkles",
  "category": "language",
  "config": {
    "type": "llm",
    "instructions": "You are a sentiment analysis engine. Given text, return sentiment (positive/negative/neutral), a score from -1 to 1, and a one-line reason.",
    "inputHint": "{\\"input\\": \\"text to analyze\\"}"
  }
}`

const HTTP_EXAMPLE = `{
  "name": "My HTTP Service",
  "description": "Calls my own API endpoint as a tool.",
  "config": {
    "type": "http",
    "endpoint": "https://example.com/api/process",
    "inputHint": "{\\"input\\": \\"query\\"}"
  }
}`

export function PluginsView() {
  const { plugins, refreshPlugins, refreshTools, setTab } = useApp()
  const { toast } = useToast()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [jsonText, setJsonText] = useState('')
  const [jsonBusy, setJsonBusy] = useState(false)
  const [confirm, setConfirm] = useState<{ id: string; name: string; source: string } | null>(null)
  const catalogRef = useRef<HTMLElement>(null)
  const jsonInputRef = useRef<HTMLTextAreaElement>(null)

  const installed = plugins.filter((p) => p.installed)
  const marketplace = plugins.filter((p) => !p.installed)

  const patch = async (id: string, data: { installed?: boolean; enabled?: boolean }, okMsg: string) => {
    setBusyId(id)
    try {
      await api.patchPlugin(id, data)
      await refreshPlugins()
      await refreshTools()
      toast({ title: okMsg })
    } catch (e) {
      toast({ title: 'Action failed', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id: string, name: string) => {
    setBusyId(id)
    try {
      await api.deletePlugin(id)
      await refreshPlugins()
      await refreshTools()
      toast({ title: `Uninstalled ${name}`, description: 'The plugin and its tool were removed.' })
    } catch (e) {
      toast({ title: 'Uninstall failed', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const doUninstall = async () => {
    if (!confirm) return
    const { id, name, source } = confirm
    setConfirm(null)
    if (source === 'custom' || source === 'github') {
      await remove(id, name)
    } else {
      // catalog plugin: return it to the marketplace
      await patch(id, { installed: false, enabled: false }, `${name} uninstalled`)
    }
  }

  const installJson = async () => {
    setJsonBusy(true)
    try {
      const payload = JSON.parse(jsonText) as unknown
      const { plugin } = await api.installCustomPlugin(payload)
      await refreshPlugins()
      await refreshTools()
      toast({ title: `Installed ${plugin.name}`, description: 'The agent can now use this plugin as a tool.' })
      setJsonText('')
    } catch (e) {
      toast({
        title: 'Invalid plugin JSON',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      })
    } finally {
      setJsonBusy(false)
    }
  }

  return (
    <div className="grid-bg h-full overflow-y-auto nice-scroll">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6 space-y-8">
        {/* header */}
        <header className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Puzzle className="h-5 w-5 text-primary" />
            <h1 className="text-lg font-semibold">Plugins</h1>
            <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
              {installed.length} installed
            </Badge>
          </div>
          <p className="text-ui text-muted-foreground">
            Extend the agent with capabilities. Installed plugins arm new tools the agent can pick during missions.
          </p>
        </header>

        {/* installed */}
        <section aria-label="Installed plugins" className="space-y-3">
          <h2 className="terminal-label text-micro text-muted-foreground">{'// installed'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {installed.map((p) => {
              const Icon = pluginIcon(p.icon)
              return (
                <div
                  key={p.id}
                  className={cn(
                    'rounded-xl border p-4 transition-colors',
                    p.enabled ? 'border-foreground/10 bg-card' : 'border-foreground/8 bg-nx-deep/50 opacity-60'
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10">
                      <Icon className="h-4.5 w-4.5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-medium">{p.name}</h3>
                        <Badge variant="outline" className="h-4 px-1.5 text-micro border-foreground/15 bg-foreground/5 text-muted-foreground">
                          {p.category}
                        </Badge>
                        {p.source === 'custom' && (
                          <Badge variant="outline" className="h-4 px-1.5 text-micro border-foreground/10 bg-foreground/4 text-foreground/85">
                            custom
                          </Badge>
                        )}
                        {p.source === 'github' && (
                          <Badge variant="outline" className="h-4 px-1.5 text-micro border-border/30 bg-muted-foreground/10 text-foreground/85">
                            github
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{p.description}</p>
                      <div className="mt-2.5 flex items-center gap-3">
                        <span className="inline-flex items-center gap-1 text-micro text-muted-foreground">
                          <Zap className="h-3 w-3 text-muted-foreground" /> {p.usageCount} uses
                        </span>
                        {p.toolSlug && (
                          <code className="rounded bg-nx-deep/70 px-1.5 py-0.5 font-mono text-micro text-foreground/85">
                            {p.toolSlug}()
                          </code>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <Switch
                        checked={p.enabled}
                        disabled={busyId === p.id}
                        onCheckedChange={(v) => void patch(p.id, { enabled: v }, v ? `${p.name} enabled` : `${p.name} disabled`)}
                        aria-label={`Toggle ${p.name}`}
                      />
                      <button
                        className="inline-flex items-center gap-1 text-micro text-muted-foreground transition-colors hover:text-danger disabled:opacity-40"
                        disabled={busyId === p.id}
                        onClick={() => setConfirm({ id: p.id, name: p.name, source: p.source })}
                        aria-label={`Uninstall ${p.name}`}
                      >
                        <PackageX className="h-3.5 w-3.5" /> uninstall
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
            {installed.length === 0 && (
              <EmptyState
                className="col-span-full"
                icon={Puzzle}
                eyebrow="// capability extensions"
                title="No plugins installed yet"
                description="Plugins extend the agent with new callable tools backed by AI instructions or HTTP endpoints."
                steps={PLUGIN_GUIDE}
                actions={
                  <>
                    {marketplace.length > 0 ? (
                      <Button
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                        Get Started — Browse Catalog
                      </Button>
                    ) : (
                      <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setTab('marketplace')}>
                        <Store className="h-3.5 w-3.5" />
                        Get Started — Open Marketplace
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1.5 border-foreground/10 bg-transparent text-xs"
                      onClick={() => {
                        setJsonText(JSON_TEMPLATE)
                        jsonInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        jsonInputRef.current?.focus()
                      }}
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      Start with LLM JSON template
                    </Button>
                  </>
                }
              />
            )}
          </div>
        </section>

        {/* marketplace (local catalog) */}
        <section ref={catalogRef} aria-label="Plugin catalog" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="terminal-label text-micro text-muted-foreground">{'// catalog'}</h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 border-primary/30 bg-primary/10 px-2.5 text-micro text-primary hover:bg-primary/20 hover:text-primary"
              onClick={() => setTab('marketplace')}
            >
              <Store className="h-3.5 w-3.5" />
              More sources
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-2">
            {marketplace.map((p) => {
              const Icon = pluginIcon(p.icon)
              return (
                <div key={p.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-foreground/10 bg-foreground/5">
                      <Icon className="h-4.5 w-4.5 text-foreground/85" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-medium">{p.name}</h3>
                        <Badge variant="outline" className="h-4 px-1.5 text-micro border-foreground/15 bg-foreground/5 text-muted-foreground">
                          {p.category}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{p.description}</p>
                      {p.toolSlug && (
                        <code className="mt-2 inline-block rounded bg-nx-deep/70 px-1.5 py-0.5 font-mono text-micro text-foreground/85">
                          +{p.toolSlug}()
                        </code>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary text-xs"
                      disabled={busyId === p.id}
                      onClick={() => void patch(p.id, { installed: true, enabled: true }, `${p.name} installed`)}
                    >
                      {busyId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      Install
                    </Button>
                  </div>
                </div>
              )
            })}
            {marketplace.length === 0 && (
              <EmptyState
                className="col-span-full"
                icon={Store}
                eyebrow="// catalog synced"
                title="All catalog plugins are installed"
                description="Every built-in catalog plugin is already active. Discover additional integrations from GitHub, npm, or custom manifests."
                actions={
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 border-primary/30 bg-primary/10 text-xs text-primary hover:bg-primary/20 hover:text-primary"
                    onClick={() => setTab('marketplace')}
                  >
                    <Store className="h-3.5 w-3.5" />
                    Explore Marketplace
                  </Button>
                }
              />
            )}
          </div>
        </section>

        {/* custom JSON */}
        <section aria-label="Install custom plugin" className="space-y-3">
          <h2 className="terminal-label text-micro text-muted-foreground">{'// install from json'}</h2>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="mb-3 text-xs text-muted-foreground">
              Paste a plugin definition. <code className="text-foreground/85">type: &quot;llm&quot;</code> plugins run on the AI
              core with your instructions; <code className="text-foreground/85">type: &quot;http&quot;</code> plugins POST{' '}
              <code className="text-foreground/85">{'{ input }'}</code> to your endpoint. Skills and MCP servers can be
              installed from the Marketplace.
            </p>
            <Textarea
              ref={jsonInputRef}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder={JSON_TEMPLATE}
              rows={9}
              className="resize-y border-foreground/10 bg-nx-deep/70 font-mono text-xs focus-visible:ring-primary/40"
              aria-label="Custom plugin JSON"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="gap-1.5 text-xs"
                disabled={jsonBusy || !jsonText.trim()}
                onClick={() => void installJson()}
              >
                {jsonBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Install Plugin
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-foreground/10 bg-transparent text-xs"
                onClick={() => setJsonText(JSON_TEMPLATE)}
              >
                LLM template
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-foreground/10 bg-transparent text-xs"
                onClick={() => setJsonText(HTTP_EXAMPLE)}
              >
                HTTP template
              </Button>
            </div>
          </div>
        </section>
      </div>

      {/* uninstall confirm */}
      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent className="border-foreground/10 bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Uninstall {confirm?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.source === 'custom' || confirm?.source === 'github'
                ? 'This plugin and its tool will be permanently removed. You can reinstall it from its JSON definition or GitHub URL.'
                : 'The plugin will be removed from the agent and returned to the catalog — you can reinstall it anytime.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-foreground/10 bg-transparent">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="gap-1.5 bg-danger/90 text-status-foreground hover:bg-danger"
              onClick={() => void doUninstall()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Uninstall
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
