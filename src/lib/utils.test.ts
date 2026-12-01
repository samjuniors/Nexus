import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cn } from './utils'

test('cn keeps Nexus type-scale sizes alongside text colours', () => {
  assert.equal(cn('text-primary-foreground', 'text-micro'), 'text-primary-foreground text-micro')
  assert.equal(cn('text-ui text-success'), 'text-ui text-success')
})

test('cn still resolves real conflicts', () => {
  assert.equal(cn('text-xs', 'text-micro'), 'text-micro')
  assert.equal(cn('text-info', 'text-danger'), 'text-danger')
})
