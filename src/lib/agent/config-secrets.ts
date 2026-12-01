// Redacts credentials stored inside plugin / MCP `configJson` before rows leave the server.
// Settings > Connect saves Composio API keys and service auth headers there; tools read the
// raw row server-side, but HTTP responses must only ever carry a masked hint.

const SECRET_KEYS = new Set([
  'apikey',
  'authheadervalue',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'clientsecret',
  'password',
])

export function maskSecret(secret: string | undefined | null): string | null {
  const clean = (secret ?? '').trim()
  if (!clean) return null
  if (clean.length <= 4) return '••••'
  return `••••••${clean.slice(-4)}`
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_KEYS.has(k.toLowerCase()) && typeof v === 'string' ? maskSecret(v) : redactValue(v)
  }
  return out
}

/** Returns configJson with secret fields masked; unparsable JSON is withheld entirely (fail closed). */
export function redactConfigJson(raw: string | null | undefined): string {
  if (!raw) return raw ?? ''
  try {
    return JSON.stringify(redactValue(JSON.parse(raw)))
  } catch {
    return '{}'
  }
}

/** Shallow-copies a plugin / MCP row with its configJson redacted. */
export function redactConfigRow<T extends { configJson?: string | null }>(row: T): T {
  if (!row || typeof row.configJson !== 'string') return row
  return { ...row, configJson: redactConfigJson(row.configJson) }
}
