import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1'

function getBearerAuth(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.trim().length <= 7) {
    return null
  }
  return authHeader
}

function sanitizeId(value: string | null | undefined, fallback = '@default'): string {
  const clean = (value ?? '').trim()
  if (!clean) return fallback
  if (clean === '@default') return '@default'
  if (!/^[a-zA-Z0-9._:@-]+$/.test(clean) || clean.length > 200) {
    return fallback
  }
  return clean
}

async function googleTasksFetch(url: string, authHeader: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: authHeader,
      ...(init?.headers ?? {}),
    },
  })
  const text = await res.text()
  let data: unknown = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { raw: text }
  }
  return { ok: res.ok, status: res.status, data }
}

function extractApiError(data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const errObj = (data as { error?: { message?: string } | string }).error
    if (typeof errObj === 'string' && errObj) return errObj
    if (errObj && typeof errObj === 'object' && typeof errObj.message === 'string') {
      return errObj.message
    }
  }
  return fallback
}

/**
 * GET /api/google/tasks?tasklistId=@default
 * Returns user's Google Task Lists and tasks in the selected list.
 */
export async function GET(req: NextRequest) {
  const authHeader = getBearerAuth(req)
  if (!authHeader) {
    return NextResponse.json(
      { error: 'Google Workspace sign-in required.', needsAuth: true },
      { status: 401 }
    )
  }

  const tasklistId = sanitizeId(req.nextUrl.searchParams.get('tasklistId'), '@default')
  const showCompleted = req.nextUrl.searchParams.get('showCompleted') !== 'false'

  try {
    const [listsRes, tasksRes] = await Promise.all([
      googleTasksFetch(`${TASKS_API_BASE}/users/@me/lists?maxResults=30`, authHeader),
      googleTasksFetch(
        `${TASKS_API_BASE}/lists/${encodeURIComponent(tasklistId)}/tasks?maxResults=50&showCompleted=${showCompleted ? 'true' : 'false'}&showHidden=${showCompleted ? 'true' : 'false'}`,
        authHeader
      ),
    ])

    if (!listsRes.ok) {
      return NextResponse.json(
        {
          error: extractApiError(listsRes.data, 'Failed to fetch Google Task lists'),
          needsAuth: listsRes.status === 401 || listsRes.status === 403,
        },
        { status: listsRes.status }
      )
    }

    if (!tasksRes.ok) {
      return NextResponse.json(
        {
          error: extractApiError(tasksRes.data, 'Failed to fetch Google Tasks'),
          needsAuth: tasksRes.status === 401 || tasksRes.status === 403,
        },
        { status: tasksRes.status }
      )
    }

    const taskLists = ((listsRes.data as { items?: unknown[] })?.items ?? []) as Array<{
      id: string
      title: string
      updated?: string
    }>
    const tasks = ((tasksRes.data as { items?: unknown[] })?.items ?? []) as Array<{
      id: string
      title?: string
      notes?: string
      status?: 'needsAction' | 'completed'
      due?: string
      updated?: string
      completed?: string
    }>

    return NextResponse.json({
      tasklistId,
      taskLists: taskLists.map((l) => ({
        id: l.id,
        title: l.title || 'Untitled List',
        updated: l.updated,
      })),
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title || '(Untitled task)',
        notes: t.notes || '',
        status: t.status === 'completed' ? 'completed' : 'needsAction',
        due: t.due || null,
        updated: t.updated || null,
      })),
    })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Google Tasks request failed' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/google/tasks
 * Creates a task in the selected Google Task List (after client-side explicit user confirmation).
 */
export async function POST(req: NextRequest) {
  const authHeader = getBearerAuth(req)
  if (!authHeader) {
    return NextResponse.json(
      { error: 'Google Workspace sign-in required.', needsAuth: true },
      { status: 401 }
    )
  }

  try {
    const body = (await req.json()) as Record<string, unknown>
    const tasklistId = sanitizeId(typeof body.tasklistId === 'string' ? body.tasklistId : undefined, '@default')
    const title = String(body.title ?? '').trim().slice(0, 300)
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 4000) : ''
    const dueRaw = typeof body.due === 'string' ? body.due.trim() : ''

    if (!title) {
      return NextResponse.json({ error: 'Task title is required.' }, { status: 400 })
    }

    const payload: Record<string, string> = { title }
    if (notes) payload.notes = notes
    if (dueRaw) {
      // Google Tasks API requires RFC 3339 timestamp for due dates (YYYY-MM-DDT00:00:00.000Z)
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dueRaw)
        ? new Date(`${dueRaw}T00:00:00.000Z`)
        : new Date(dueRaw)
      if (!Number.isNaN(parsed.getTime())) {
        payload.due = parsed.toISOString()
      }
    }

    const res = await googleTasksFetch(
      `${TASKS_API_BASE}/lists/${encodeURIComponent(tasklistId)}/tasks`,
      authHeader,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    )

    if (!res.ok) {
      return NextResponse.json(
        {
          error: extractApiError(res.data, 'Failed to create Google Task'),
          needsAuth: res.status === 401 || res.status === 403,
        },
        { status: res.status }
      )
    }

    return NextResponse.json({ ok: true, task: res.data })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to create Google Task' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/google/tasks
 * Updates a Google Task (e.g. toggling completed / needsAction or editing title/notes).
 */
export async function PATCH(req: NextRequest) {
  const authHeader = getBearerAuth(req)
  if (!authHeader) {
    return NextResponse.json(
      { error: 'Google Workspace sign-in required.', needsAuth: true },
      { status: 401 }
    )
  }

  try {
    const body = (await req.json()) as Record<string, unknown>
    const tasklistId = sanitizeId(typeof body.tasklistId === 'string' ? body.tasklistId : undefined, '@default')
    const taskId = sanitizeId(typeof body.taskId === 'string' ? body.taskId : undefined, '')

    if (!taskId || taskId === '@default') {
      return NextResponse.json({ error: 'Valid taskId is required.' }, { status: 400 })
    }

    const patch: Record<string, unknown> = {}
    if (body.status === 'completed' || body.status === 'needsAction') {
      patch.status = body.status
      patch.completed = body.status === 'completed' ? new Date().toISOString() : null
    }
    if (typeof body.title === 'string' && body.title.trim()) {
      patch.title = body.title.trim().slice(0, 300)
    }
    if (typeof body.notes === 'string') {
      patch.notes = body.notes.trim().slice(0, 4000)
    }

    const res = await googleTasksFetch(
      `${TASKS_API_BASE}/lists/${encodeURIComponent(tasklistId)}/tasks/${encodeURIComponent(taskId)}`,
      authHeader,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }
    )

    if (!res.ok) {
      return NextResponse.json(
        {
          error: extractApiError(res.data, 'Failed to update Google Task'),
          needsAuth: res.status === 401 || res.status === 403,
        },
        { status: res.status }
      )
    }

    return NextResponse.json({ ok: true, task: res.data })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to update Google Task' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/google/tasks
 * Deletes a task from the selected Google Task List (after explicit confirmation).
 */
export async function DELETE(req: NextRequest) {
  const authHeader = getBearerAuth(req)
  if (!authHeader) {
    return NextResponse.json(
      { error: 'Google Workspace sign-in required.', needsAuth: true },
      { status: 401 }
    )
  }

  try {
    const body = (await req.json()) as Record<string, unknown>
    const tasklistId = sanitizeId(typeof body.tasklistId === 'string' ? body.tasklistId : undefined, '@default')
    const taskId = sanitizeId(typeof body.taskId === 'string' ? body.taskId : undefined, '')

    if (!taskId || taskId === '@default') {
      return NextResponse.json({ error: 'Valid taskId is required.' }, { status: 400 })
    }

    const res = await googleTasksFetch(
      `${TASKS_API_BASE}/lists/${encodeURIComponent(tasklistId)}/tasks/${encodeURIComponent(taskId)}`,
      authHeader,
      { method: 'DELETE' }
    )

    if (!res.ok) {
      return NextResponse.json(
        {
          error: extractApiError(res.data, 'Failed to delete Google Task'),
          needsAuth: res.status === 401 || res.status === 403,
        },
        { status: res.status }
      )
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to delete Google Task' },
      { status: 500 }
    )
  }
}
