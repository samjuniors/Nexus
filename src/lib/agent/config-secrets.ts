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

const SECRET_QUERY_PARAM = /^(api[-_]?key|key|token|access[-_]?token|refresh[-_]?token|auth|authorization|bearer|secret|client[-_]?secret|password|pass|pwd|sig|signature|session|sessionid|code|x-api-key)$/i
const URL_KEYS = new Set(['endpoint', 'mcpurl', 'url', 'webhookurl', 'byoawebhookurl'])

/** Token-like path segment: long, URL-safe and mixing letters with digits. */
function looksLikeToken(segment: string): boolean {
  return segment.length >= 20 && /^[A-Za-z0-9_.~-]+$/.test(segment) && /\d/.test(segment) && /[A-Za-z]/.test(segment)
}

/**
 * Display form of a connection URL with embedded credentials masked: userinfo, secret-looking
 * query values, token-like path segments and the fragment. Unparsable URLs are withheld.
 */
export function redactUrl(raw: string | undefined | null): string {
  const value = (raw ?? '').trim()
  if (!value) return ''
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return '[unparsable URL withheld]'
  }
  const auth = url.username || url.password ? '••••@' : ''
  const decode = (seg: string) => {
    try {
      return decodeURIComponent(seg)
    } catch {
      return seg
    }
  }
  const pathname = url.pathname
    .split('/')
    .map((seg) => (looksLikeToken(decode(seg)) ? maskSecret(decode(seg)) : seg))
    .join('/')
  const params = [...url.searchParams.entries()].map(([k, v]) =>
    `${encodeURIComponent(k)}=${SECRET_QUERY_PARAM.test(k) || looksLikeToken(v) ? maskSecret(v) ?? '' : encodeURIComponent(v)}`
  )
  return `${url.protocol}//${auth}${url.host}${pathname}${params.length ? `?${params.join('&')}` : ''}${url.hash ? '#••••' : ''}`
}

/** True when a submitted URL is just the redacted display of the stored one (an unchanged form field). */
export function isRedactedEcho(submitted: string | undefined | null, stored: string | undefined | null): boolean {
  const s = (submitted ?? '').trim()
  return Boolean(s && stored && s === redactUrl(stored) && s !== stored.trim())
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = k.toLowerCase()
    out[k] =
      SECRET_KEYS.has(key) && typeof v === 'string'
        ? maskSecret(v)
        : URL_KEYS.has(key) && typeof v === 'string'
          ? redactUrl(v)
          : redactValue(v)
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
