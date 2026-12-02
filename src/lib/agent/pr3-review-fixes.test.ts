// Regression tests for the PR #3 review findings (2026-12-01):
// shell containment, fail-closed DB, URL secret redaction, cross-origin redirect headers,
// heartbeat pause/resume, the shared heartbeat lock and company-scoped planning.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { db, createDbClient } from '@/lib/db'
import { WORKSPACE_DIR, ensureWorkspace, shellCommandStaysInWorkspace } from './workspace'
import {
  requireCapabilityPermission,
  resolvePermissionDecision,
  runWithPermissionContext,
  setPermissionPolicy,
} from './permissions'
import { isRedactedEcho, redactConfigJson, redactUrl } from './config-secrets'
import { fetchPublicExternalUrl } from './product-source-ingest'
import { getCompanyScope, runWithCompanyScope, scopeEmployees } from './company-scope'
import {
  approveCompanyTicket,
  createCompany,
  createCompanyTicket,
  deleteCompany,
  getActiveCompanyPromptContext,
  isHeartbeatRunning,
  loadCompanyRegistry,
  resumeHeartbeatAfterPermission,
  runAgentHeartbeat,
  saveCompanyRegistry,
  setActiveCompanyContext,
} from './paperclip-company'

function pauseTicketOnRun(companyId: string, ticketId: string, runId: string) {
  const registry = loadCompanyRegistry()
  const ticket = registry.companies.find((c) => c.id === companyId)!.tickets.find((t) => t.id === ticketId)!
  ticket.status = 'needs_approval'
  ticket.pausedRunId = runId
  ticket.outputSummary = 'earlier partial output'
  saveCompanyRegistry(registry)
}

function ticketState(companyId: string, ticketId: string) {
  return loadCompanyRegistry().companies.find((c) => c.id === companyId)!.tickets.find((t) => t.id === ticketId)!
}

// ---- 1. workspace_shell "Allow Always" never covers commands outside the workspace ----

test('shellCommandStaysInWorkspace accepts in-workspace commands and rejects every host escape', async () => {
  await ensureWorkspace()
  for (const cmd of ['ls', 'cat notes.txt', 'git status', 'npm test', 'echo hello', 'mkdir build', 'curl https://example.com/x']) {
    assert.equal(shellCommandStaysInWorkspace(cmd, WORKSPACE_DIR), true, cmd)
  }
  for (const cmd of [
    'cat /etc/passwd',
    'type C:\\Windows\\win.ini',
    'cat ../package.json',
    'cd ..',
    'ls ~',
    'echo $HOME',
    'echo %USERPROFILE%',
    'Get-Content $env:USERPROFILE\\.ssh\\id_rsa',
    'cp a.txt --target-directory=/tmp',
    'tar -C/etc -cf out.tar passwd',
    'git -C../repo status',
    'powershell -OutFile:C:\\Windows\\win.ini',
    'curl file:///etc/passwd',
    'curl file:///C:/Windows/win.ini',
    'ls `pwd`/..',
    'dir \\\\server\\share',
  ]) {
    assert.equal(shellCommandStaysInWorkspace(cmd, WORKSPACE_DIR), false, cmd)
  }
  // a cwd outside the workspace is never contained, whatever the command
  assert.equal(shellCommandStaysInWorkspace('ls', path.dirname(WORKSPACE_DIR)), false)
  assert.equal(shellCommandStaysInWorkspace('ls', os.tmpdir()), false)
})

test('singleUse forces a one-time decision even when workspace_shell is set to Allow Always', async () => {
  await setPermissionPolicy('workspace_shell', 'always')
  try {
    const standing = await requireCapabilityPermission({
      capability: 'workspace_shell',
      actionSummary: 'contained command',
      actionName: 'test.shell',
      target: WORKSPACE_DIR,
      payload: { command: 'ls' },
    })
    assert.equal(standing.allowed, true)
    assert.equal(standing.decision, 'always')

    // no owner UI is connected in tests -> the one-time prompt fails closed
    const escaped = await requireCapabilityPermission({
      capability: 'workspace_shell',
      actionSummary: 'escaping command',
      actionName: 'test.shell',
      target: 'host',
      payload: { command: 'cat /etc/passwd' },
      singleUse: true,
    })
    assert.equal(escaped.allowed, false)
    assert.notEqual(escaped.decision, 'always')
  } finally {
    await setPermissionPolicy('workspace_shell', 'ask')
  }
})

// ---- 2. a configured database fails closed instead of falling back to memory ----

test('configured SQLite errors surface to the caller and never silently succeed in memory', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nexus-db-'))
  const file = path.join(dir, 'corrupt.db')
  writeFileSync(file, 'this is not a sqlite database')
  const client = createDbClient(`file:${file.replace(/\\/g, '/')}`, true)
  try {
    await assert.rejects(() =>
      client.permissionAuditLog.create({
        data: { capability: 'workspace_shell', actionSummary: 'must not be volatile', decision: 'always', actor: 'test' },
      })
    )
    await assert.rejects(() => client.permissionGrant.findMany())
  } finally {
    await client.$disconnect().catch(() => {})
  }
})

// ---- 3. credentials embedded in connection URLs are masked for the browser ----

test('redactUrl masks userinfo, secret query values and token-like path segments', () => {
  const raw = 'https://user:hunter2@mcp.composio.dev/v3/mcp/ab12cd34ef56gh78ij90kl12/sse?api_key=sk_live_ABCDEF123456&customerId=acme#frag'
  const shown = redactUrl(raw)
  for (const secret of ['hunter2', 'user:', 'ab12cd34ef56gh78ij90kl12', 'sk_live_ABCDEF123456', 'frag']) {
    assert.ok(!shown.includes(secret), `${secret} leaked in ${shown}`)
  }
  assert.ok(shown.startsWith('https://••••@mcp.composio.dev/v3/mcp/'))
  assert.ok(shown.includes('customerId=acme'))
  assert.equal(redactUrl('https://api.example.com/hook'), 'https://api.example.com/hook')
  assert.equal(redactUrl('not a url'), '[unparsable URL withheld]')

  // an unchanged (echoed) masked field keeps the stored URL; a new URL is taken as-is
  assert.equal(isRedactedEcho(shown, raw), true)
  assert.equal(isRedactedEcho('https://other.example.com/mcp', raw), false)

  const cfg = JSON.parse(redactConfigJson(JSON.stringify({ endpoint: raw, mcpUrl: raw, type: 'http' })))
  assert.ok(!cfg.endpoint.includes('sk_live_ABCDEF123456'))
  assert.ok(!cfg.mcpUrl.includes('hunter2'))
  assert.equal(cfg.type, 'http')
})

test('GET /api/connect never returns a credential embedded in a Composio MCP or service URL', async () => {
  const { GET } = await import('@/app/api/connect/route')
  const secretUrl = 'https://mcp.composio.dev/partner/composio/abc123def456ghi789jkl0/mcp?token=tok_SECRETVALUE_12345'
  const created = await db.plugin.upsert({
    where: { slug: 'composio-connect' },
    create: {
      slug: 'composio-connect',
      name: 'Composio',
      description: 'test',
      category: 'integration',
      source: 'connect',
      installed: true,
      enabled: true,
      configJson: JSON.stringify({ type: 'composio', mcpUrl: secretUrl }),
    },
    update: { configJson: JSON.stringify({ type: 'composio', mcpUrl: secretUrl }) },
  })
  try {
    const res = await GET()
    const text = await res.text()
    assert.ok(!text.includes('tok_SECRETVALUE_12345'), 'query token leaked')
    assert.ok(!text.includes('abc123def456ghi789jkl0'), 'path token leaked')
  } finally {
    await db.plugin.delete({ where: { id: created.id } }).catch(() => {})
  }
})

// ---- 4. auth headers never follow a redirect to another origin ----

test('fetchPublicExternalUrl strips credential headers on cross-origin redirects only', async () => {
  const originalFetch = globalThis.fetch
  const seen: { url: string; headers: Headers }[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    seen.push({ url, headers: new Headers(init?.headers) })
    if (url.endsWith('/start')) return new Response(null, { status: 302, headers: { location: 'https://93.184.216.34/same' } })
    if (url.endsWith('/same')) return new Response(null, { status: 302, headers: { location: 'https://93.184.216.35/elsewhere' } })
    return new Response('ok', { status: 200 })
  }) as typeof fetch
  try {
    const res = await fetchPublicExternalUrl('https://93.184.216.34/start', {
      headers: { Authorization: 'Bearer secret', 'x-api-key': 'k', 'X-Service-Token': 'custom', Accept: 'application/json' },
    })
    assert.equal(res.status, 200)
    assert.equal(seen.length, 3)
    // same-origin hop keeps credentials
    assert.equal(seen[1].headers.get('authorization'), 'Bearer secret')
    // cross-origin hop drops every credential header, keeps benign ones
    const cross = seen[2].headers
    assert.equal(cross.get('authorization'), null)
    assert.equal(cross.get('x-api-key'), null)
    assert.equal(cross.get('x-service-token'), null)
    assert.equal(cross.get('accept'), 'application/json')
  } finally {
    globalThis.fetch = originalFetch
  }
})

// ---- 5-7. heartbeats: pause/resume, shared lock, company isolation ----

test('a heartbeat paused on a permission cannot be approved to done; resolving the permission requeues or blocks it', async () => {
  const originalActiveId = loadCompanyRegistry().activeCompanyId
  const company = createCompany({ companyName: 'Paused Heartbeat Co', mission: 'Verify resume after approval' })
  try {
    const approvedTicket = createCompanyTicket({ companyId: company.id, title: 'Needs shell', assigneeId: null })
    const deniedTicket = createCompanyTicket({ companyId: company.id, title: 'Needs desktop', assigneeId: null })
    pauseTicketOnRun(company.id, approvedTicket.id, 'run_resume_ok')

    // founder sign-off records approval but does not complete a permission-paused ticket
    const signed = approveCompanyTicket(approvedTicket.id, 'Founder', company.id)
    assert.equal(signed?.status, 'needs_approval')
    assert.equal(signed?.approvedBy, 'Founder')

    const resumed = await resumeHeartbeatAfterPermission('run_resume_ok', 'once')
    assert.equal(resumed.resumed, true)
    assert.equal(ticketState(company.id, approvedTicket.id).status, 'queued')
    assert.equal(ticketState(company.id, approvedTicket.id).pausedRunId, null)

    // end-to-end: a deferred request for the paused run, denied by the owner, blocks the ticket
    const runId = `run_deny_${Date.now()}`
    pauseTicketOnRun(company.id, deniedTicket.id, runId)
    const deferred = await runWithPermissionContext({ runId, deferWhenOffline: true }, () =>
      requireCapabilityPermission({
        capability: 'workspace_shell',
        actionSummary: 'heartbeat shell step',
        actionName: 'test.heartbeat',
        target: 'host',
        payload: { command: 'npm install' },
      })
    )
    assert.equal(deferred.allowed, false)
    assert.ok(deferred.requestId)
    const decided = await resolvePermissionDecision(deferred.requestId!, 'deny', deferred.actionHash)
    assert.equal(decided.ok, true)
    for (let i = 0; i < 40 && ticketState(company.id, deniedTicket.id).status !== 'blocked'; i++) {
      await new Promise((r) => setTimeout(r, 25))
    }
    assert.equal(ticketState(company.id, deniedTicket.id).status, 'blocked')

    assert.deepEqual(await resumeHeartbeatAfterPermission('run_unrelated', 'once'), { resumed: false })
  } finally {
    deleteCompany(company.id)
    setActiveCompanyContext(originalActiveId, null)
  }
})

test('manual and scheduled heartbeats share one per-employee lock', async () => {
  const originalActiveId = loadCompanyRegistry().activeCompanyId
  const company = createCompany({ companyName: 'Locked Heartbeat Co', mission: 'Verify heartbeat locking' })
  const emp = await db.aiEmployee.create({
    data: {
      slug: `lock-test-${Date.now()}`,
      name: 'Lock Tester',
      title: 'QA',
      department: 'Product & Development',
      kind: 'employee',
      role: 'Verify locking',
      systemPrompt: 'test',
      status: 'active',
      autonomy: 'autonomous',
    },
  })
  try {
    const first = runAgentHeartbeat(emp.id, company.id) // takes the lock synchronously
    assert.equal(isHeartbeatRunning(emp.id, company.id), true)
    const second = await runAgentHeartbeat(emp.id, company.id)
    assert.equal(second.skipped, true)
    assert.equal(second.ticket, null)
    const done = await first
    assert.notEqual(done.skipped, true)
    assert.equal(isHeartbeatRunning(emp.id, company.id), false)
  } finally {
    await db.aiEmployee.delete({ where: { id: emp.id } }).catch(() => {})
    deleteCompany(company.id)
    setActiveCompanyContext(originalActiveId, null)
  }
})

test('heartbeat planning context and employees are confined to the heartbeat company', async () => {
  const originalActiveId = loadCompanyRegistry().activeCompanyId
  const active = createCompany({ companyName: 'Active Alpha Co', mission: 'Alpha mission secret' })
  const other = createCompany({ companyName: 'Other Beta Co', mission: 'Beta mission' })
  try {
    setActiveCompanyContext(active.id, null)
    const scoped = getActiveCompanyPromptContext(other.id)
    assert.ok(scoped.includes('Other Beta Co'))
    assert.ok(!scoped.includes('Active Alpha Co'))
    assert.ok(!scoped.includes('Alpha mission secret'))
    assert.equal(getActiveCompanyPromptContext('company_that_does_not_exist'), '')
    assert.ok(getActiveCompanyPromptContext().includes('Active Alpha Co'))

    const everyone = [{ id: 'e1' }, { id: 'e2' }, { id: 'e3' }]
    assert.deepEqual(scopeEmployees(everyone), everyone)
    await runWithCompanyScope({ companyId: other.id, employeeIds: ['e2'] }, async () => {
      await new Promise((r) => setTimeout(r, 1))
      assert.equal(getCompanyScope()?.companyId, other.id)
      assert.deepEqual(scopeEmployees(everyone), [{ id: 'e2' }])
    })
    assert.equal(getCompanyScope(), undefined)
  } finally {
    deleteCompany(active.id)
    deleteCompany(other.id)
    setActiveCompanyContext(originalActiveId, null)
  }
})

// ---- Independent verification follow-ups (2026-12-01) ----

test('desktop and device shells always need a one-time decision, even with workspace_shell and desktop_bridge on Allow Always', async () => {
  await setPermissionPolicy('workspace_shell', 'always')
  await setPermissionPolicy('desktop_bridge', 'always')
  try {
    const { POST } = await import('@/app/api/computer-control/route')
    const res = await POST(
      new Request('http://127.0.0.1:3000/api/computer-control', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'windows_action', bridgeAction: 'shell', deviceId: 'local_host', command: 'echo nexus-test' }),
      })
    )
    assert.equal(res.status, 403)

    const { executeTool } = await import('./tools')
    const tool = await executeTool('device_control', { action: 'shell', deviceId: 'local_host', command: 'echo nexus-test' }, '', null)
    assert.equal(tool.ok, false)
  } finally {
    await setPermissionPolicy('workspace_shell', 'ask')
    await setPermissionPolicy('desktop_bridge', 'ask')
  }
})

test('getRunPermissionOutcome distinguishes pending, approved-but-unused and denied run requests', async () => {
  const { getRunPermissionOutcome } = await import('./permissions')
  const raise = (runId: string, command: string) =>
    runWithPermissionContext({ runId, deferWhenOffline: true }, () =>
      requireCapabilityPermission({
        capability: 'workspace_shell',
        actionSummary: 'heartbeat step',
        actionName: 'test.outcome',
        target: 'host',
        payload: { command },
      })
    )
  const approvedRun = `run_outcome_ok_${Date.now()}`
  const req = await raise(approvedRun, 'npm install left-pad')
  assert.equal(await getRunPermissionOutcome(approvedRun), 'pending')
  assert.equal((await resolvePermissionDecision(req.requestId!, 'once', req.actionHash)).ok, true)
  assert.equal(await getRunPermissionOutcome(approvedRun), 'approved')

  const deniedRun = `run_outcome_deny_${Date.now()}`
  const req2 = await raise(deniedRun, 'npm install right-pad')
  assert.equal((await resolvePermissionDecision(req2.requestId!, 'deny', req2.actionHash)).ok, true)
  assert.equal(await getRunPermissionOutcome(deniedRun), 'denied')

  const mixedRun = `run_outcome_mixed_${Date.now()}`
  const m1 = await raise(mixedRun, 'npm install first-pkg')
  const m2 = await raise(mixedRun, 'npm install second-pkg')
  assert.equal((await resolvePermissionDecision(m1.requestId!, 'once', m1.actionHash)).ok, true)
  assert.equal((await resolvePermissionDecision(m2.requestId!, 'deny', m2.actionHash)).ok, true)
  assert.equal(await getRunPermissionOutcome(mixedRun), 'denied')

  assert.equal(await getRunPermissionOutcome('run_without_requests'), null)
})

test('paused connect plugins and remote MCP servers fail closed even on direct executeTool calls', async () => {
  const { executeTool } = await import('./tools')
  const slug = `paused-svc-${Date.now()}`
  const toolSlug = `x_${slug}`
  const plugin = await db.plugin.create({
    data: {
      slug,
      name: 'Paused Service',
      description: 'test',
      category: 'integrations',
      source: 'connect',
      installed: true,
      enabled: false,
      toolSlug,
      configJson: JSON.stringify({ type: 'http', endpoint: 'https://api.example.com/hook' }),
    },
  })
  const mcpSlug = `pausedmcp${Date.now()}`
  const mcp = await db.mcpServer.create({
    data: {
      slug: mcpSlug,
      name: 'Paused MCP',
      description: 'test',
      status: 'disconnected',
      mode: 'remote',
      toolsJson: JSON.stringify([{ slug: `${mcpSlug}.ping`, name: 'ping', description: 'ping' }]),
      configJson: JSON.stringify({ type: 'mcp', endpoint: 'https://mcp.example.com/rpc' }),
      enabled: false,
    },
  })
  try {
    const pluginRes = await executeTool(toolSlug, { input: 'hi' }, '', null)
    assert.equal(pluginRes.ok, false)
    assert.match(pluginRes.summary, /paused/i)

    const mcpRes = await executeTool(`${mcp.slug}.ping`, { input: 'hi' }, '', null)
    assert.equal(mcpRes.ok, false)
    assert.match(mcpRes.summary, /paused/i)
  } finally {
    await db.plugin.delete({ where: { id: plugin.id } }).catch(() => {})
    await db.mcpServer.delete({ where: { id: mcp.id } }).catch(() => {})
  }
})

test('company snapshots and agent-config responses never expose the BYOA signing secret or webhook URL credentials', async () => {
  const { getCompanySnapshot, toPublicAgentConfig, updateAgentPaperclipConfig } = await import('./paperclip-company')
  const originalActiveId = loadCompanyRegistry().activeCompanyId
  const company = createCompany({ companyName: 'BYOA Secret Co', mission: 'Keep secrets server-side' })
  try {
    setActiveCompanyContext(company.id, null)
    const cfg = updateAgentPaperclipConfig(
      'agent_byoa_test',
      { byoaWebhookUrl: 'https://agents.example.com/hook?token=tok_BYOA_SECRET_998877', byoaSecretHeader: 'sig_SUPER_SECRET_123456' },
      company.id
    )
    const text = JSON.stringify(await getCompanySnapshot({ companyId: company.id }))
    assert.ok(!text.includes('sig_SUPER_SECRET_123456'))
    assert.ok(!text.includes('tok_BYOA_SECRET_998877'))
    const pub = toPublicAgentConfig(cfg)
    assert.equal(pub.byoaSecretHeader, '••••••3456')
    assert.ok(pub.byoaWebhookUrl?.startsWith('https://agents.example.com/hook?token='))
    // the stored config keeps the real values for the server-side webhook call
    assert.equal(cfg.byoaSecretHeader, 'sig_SUPER_SECRET_123456')
  } finally {
    deleteCompany(company.id)
    setActiveCompanyContext(originalActiveId, null)
  }
})

test('background heartbeats and automations do not hijack live UI with focus-seizing commands', async () => {
  const { controlBus } = await import('./control-bus')
  const sent: string[] = []
  const fakeWs = {
    readyState: 1,
    send: (msg: string) => sent.push(msg),
    on: () => {},
  } as unknown as import('ws').WebSocket

  controlBus.registerUiClient(fakeWs)
  sent.length = 0 // discard control:init

  await runWithPermissionContext({ runId: 'hb_bg_1', deferWhenOffline: true }, async () => {
    controlBus.broadcastUiCommand({ command: 'open_split', mode: 'terminal', title: 'Terminal' })
  })
  await runWithCompanyScope({ companyId: 'co_bg_1', employeeIds: [] }, async () => {
    controlBus.broadcastUiCommand({ command: 'navigate_tab', tab: 'company' })
  })
  assert.equal(sent.length, 0)

  // Interactive UI-triggered commands still reach connected clients
  controlBus.broadcastUiCommand({ command: 'open_split', mode: 'browser', title: 'Live Browser' })
  assert.equal(sent.length, 1)
  assert.match(sent[0], /"command":"open_split"/)
})
