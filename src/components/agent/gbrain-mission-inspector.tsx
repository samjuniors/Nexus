'use client'

import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Circle,
  GitBranch,
  Link2,
  Loader2,
  Lock,
  Target,
  Wrench,
  XCircle,
} from 'lucide-react'
import {
  MISSION_STATUS_META,
  type MissionGraphNode,
  type MissionOverlayGraph,
  type MissionTaskStatus,
} from '@/lib/agent/gbrain-mission-graph'
import { GBRAIN_CATEGORY_MAP, type GBrainCategoryId } from '@/lib/agent/gbrain-categories'
import { cn } from '@/lib/utils'

function StatusGlyph({ status, className }: { status: MissionTaskStatus; className?: string }) {
  switch (status) {
    case 'done':
      return <CheckCircle2 className={cn('h-3.5 w-3.5 text-success', className)} />
    case 'running':
      return <Loader2 className={cn('h-3.5 w-3.5 animate-spin text-info', className)} />
    case 'failed':
      return <XCircle className={cn('h-3.5 w-3.5 text-danger', className)} />
    case 'blocked':
      return <Lock className={cn('h-3.5 w-3.5 text-warning', className)} />
    case 'pending':
      return <Circle className={cn('h-3.5 w-3.5 text-muted-foreground', className)} />
  }
}

export function GBrainMissionInspector({
  node,
  mission,
  entityLookup,
  onFocusMissionNode,
  onFocusEntityNode,
  onOpenReasoningChain,
}: {
  node: MissionGraphNode
  mission: MissionOverlayGraph
  entityLookup: Map<string, { id: string; name: string; category: GBrainCategoryId }>
  onFocusMissionNode: (id: string) => void
  onFocusEntityNode: (id: string) => void
  onOpenReasoningChain: () => void
}) {
  const statusMeta = MISSION_STATUS_META[node.status]
  const missionNodeById = new Map(mission.nodes.map((n) => [n.id, n]))
  const upstreamNodes = node.dependsOn
    .map((id) => missionNodeById.get(id))
    .filter((n): n is MissionGraphNode => Boolean(n))
  const downstreamNodes = node.dependents
    .map((id) => missionNodeById.get(id))
    .filter((n): n is MissionGraphNode => Boolean(n))
  const linkedEntities = node.linkedEntityIds
    .map((id) => entityLookup.get(id))
    .filter((e): e is { id: string; name: string; category: GBrainCategoryId } => Boolean(e))

  return (
    <div data-gbrain-mission-inspector="1" className="space-y-4 p-4">
      {/* Header */}
      <div>
        <div className="flex items-center gap-1.5 text-micro text-muted-foreground">
          {node.nodeKind === 'mission_root' ? (
            <Target className="h-3.5 w-3.5 text-info" />
          ) : (
            <StatusGlyph status={node.status} />
          )}
          <span className={cn('font-medium', statusMeta.textClass)}>{node.statusLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-micro tabular-nums">
            {node.nodeKind === 'mission_root'
              ? `${mission.completed}/${mission.total} tasks · ${mission.percent}%`
              : `Sub-goal ${node.stepIndex}/${node.totalSteps}`}
          </span>
        </div>
        <h3 className="mt-1.5 text-sm font-semibold leading-snug text-foreground">
          {node.description}
        </h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-micro text-muted-foreground">
          <Bot className="h-3 w-3 shrink-0" />
          <span className="text-foreground/90">{node.assignee}</span>
          {node.assigneeRole && (
            <>
              <span aria-hidden="true">·</span>
              <span>{node.assigneeRole}</span>
            </>
          )}
        </div>
      </div>

      {/* Mission Root Progress Bar */}
      {node.nodeKind === 'mission_root' && (
        <div className="space-y-1.5 border-t border-border/60 pt-3">
          <div className="flex items-center justify-between text-micro">
            <span className="font-medium text-muted-foreground">Mission progress</span>
            <span className="font-mono text-micro tabular-nums text-foreground">
              {mission.percent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${mission.percent}%`,
                backgroundColor: statusMeta.accent,
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-micro tabular-nums text-muted-foreground">
            <span className="text-success ">{mission.completed} done</span>
            <span>·</span>
            <span className="text-info ">{mission.running} running</span>
            {mission.failed > 0 && (
              <>
                <span>·</span>
                <span className="text-danger ">{mission.failed} failed</span>
              </>
            )}
            {mission.blocked > 0 && (
              <>
                <span>·</span>
                <span className="text-warning ">{mission.blocked} blocked</span>
              </>
            )}
            {mission.pending > 0 && (
              <>
                <span>·</span>
                <span>{mission.pending} queued</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Blocked dependency callout */}
      {node.status === 'blocked' && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/8 px-2.5 py-2 text-micro text-warning ">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Blocked by a failed upstream dependency. Inspect upstream tasks below to recover.</span>
        </div>
      )}

      {/* Upstream Dependencies */}
      {upstreamNodes.length > 0 && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1.5 text-micro font-medium text-muted-foreground">
            Depends on ({upstreamNodes.length})
          </div>
          <div className="space-y-1">
            {upstreamNodes.map((up) => (
              <button
                key={up.id}
                type="button"
                onClick={() => onFocusMissionNode(up.id)}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-info/40 hover:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <StatusGlyph status={up.status} className="h-3 w-3 shrink-0" />
                  <span className="truncate font-medium text-foreground">
                    {up.nodeKind === 'mission_root' ? 'Mission Goal' : `Step ${up.stepIndex}: ${up.title}`}
                  </span>
                </span>
                <span className={cn('shrink-0 font-mono text-micro', MISSION_STATUS_META[up.status].textClass)}>
                  {up.statusLabel}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Downstream Dependents */}
      {downstreamNodes.length > 0 && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1.5 text-micro font-medium text-muted-foreground">
            {node.nodeKind === 'mission_root' ? `Entry sub-goals (${downstreamNodes.length})` : `Unlocks (${downstreamNodes.length})`}
          </div>
          <div className="space-y-1">
            {downstreamNodes.map((down) => (
              <button
                key={down.id}
                type="button"
                onClick={() => onFocusMissionNode(down.id)}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-info/40 hover:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium text-foreground">
                    Step {down.stepIndex}: {down.title}
                  </span>
                </span>
                <span className={cn('shrink-0 font-mono text-micro', MISSION_STATUS_META[down.status].textClass)}>
                  {down.statusLabel}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Planned Tools / Capabilities */}
      {node.uses.length > 0 && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-micro font-medium text-muted-foreground">
            <Wrench className="h-3 w-3" /> Planned capabilities
          </div>
          <div className="font-mono text-micro leading-relaxed text-foreground/85">
            {node.uses.join(' · ')}
          </div>
        </div>
      )}

      {/* Executed Tool Calls */}
      {node.toolExecutions.length > 0 && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1.5 text-micro font-medium text-muted-foreground">
            Tool executions ({node.toolExecutions.length})
          </div>
          <ul className="space-y-1.5">
            {node.toolExecutions.map((exec, idx) => (
              <li
                key={`${exec.tool}-${idx}`}
                className="rounded-md border border-border/70 bg-background/70 px-2.5 py-1.5 text-micro"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-micro">
                  <span className="font-medium text-foreground">{exec.tool}</span>
                  <span className={exec.ok ? 'text-success' : 'text-danger'}>
                    {exec.ok ? 'ok' : 'error'}
                  </span>
                </div>
                <p className="mt-0.5 leading-relaxed text-muted-foreground">{exec.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Linked GBrain Knowledge Entities */}
      {linkedEntities.length > 0 && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1.5 flex items-center justify-between gap-1.5 text-micro font-medium text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Link2 className="h-3 w-3" />
              <span>Linked GBrain entities ({linkedEntities.length})</span>
            </span>
            {node.status === 'running' && (
              <span className="font-mono text-micro text-info ">
                Processing live
              </span>
            )}
          </div>
          <div className="space-y-1">
            {linkedEntities.map((ent) => {
              const cat = GBRAIN_CATEGORY_MAP[ent.category] ?? GBRAIN_CATEGORY_MAP.concepts
              const isLive = node.status === 'running'
              return (
                <button
                  key={ent.id}
                  type="button"
                  onClick={() => onFocusEntityNode(ent.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors hover:border-info/40 hover:bg-muted',
                    isLive
                      ? 'border-info/35 bg-info/8'
                      : 'border-border/70 bg-background/60'
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: isLive ? 'hsl(var(--nx-accent))' : cat.accent }}
                    />
                    <span className="truncate font-medium text-foreground">{ent.name}</span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-micro',
                      isLive ? 'text-info' : 'text-muted-foreground'
                    )}
                  >
                    {isLive ? 'Processing' : cat.shortLabel}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Analysis / Step Output */}
      {node.resultPreview && (
        <div className="border-t border-border/60 pt-3">
          <div className="mb-1 text-micro font-medium text-muted-foreground">
            {node.nodeKind === 'mission_root' ? 'Plan analysis' : 'Task output'}
          </div>
          <p className="text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap">
            {node.resultPreview}
          </p>
        </div>
      )}

      {/* Quick link to live Reasoning Chain */}
      <div className="border-t border-border/60 pt-3">
        <button
          type="button"
          onClick={onOpenReasoningChain}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-info hover:underline "
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span>Open full Reasoning Chain</span>
        </button>
      </div>
    </div>
  )
}
