import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redactConfigJson, redactConfigRow } from './config-secrets'

test('masks Composio API keys and service auth headers, keeping non-secret fields', () => {
  const raw = JSON.stringify({
    type: 'http',
    endpoint: 'https://svc.example.com/hook',
    authHeaderName: 'Authorization',
    authHeaderValue: 'Bearer sk-live-abcdef123456',
    apiKey: 'ck_live_9876543210',
    nested: { token: 'tok_secret_value' },
  })
  const out = redactConfigJson(raw)
  assert.ok(!out.includes('sk-live-abcdef123456'))
  assert.ok(!out.includes('ck_live_9876543210'))
  assert.ok(!out.includes('tok_secret_value'))
  const parsed = JSON.parse(out)
  assert.equal(parsed.endpoint, 'https://svc.example.com/hook')
  assert.equal(parsed.authHeaderName, 'Authorization')
  assert.equal(parsed.apiKey, '••••••3210')
})

test('withholds unparsable config instead of leaking it', () => {
  assert.equal(redactConfigJson('{"apiKey": "abc'), '{}')
})

test('redactConfigRow leaves the original row untouched', () => {
  const row = { id: '1', configJson: JSON.stringify({ apiKey: 'secret-key-1234' }) }
  const safe = redactConfigRow(row)
  assert.ok(row.configJson.includes('secret-key-1234'))
  assert.ok(!safe.configJson.includes('secret-key-1234'))
})
