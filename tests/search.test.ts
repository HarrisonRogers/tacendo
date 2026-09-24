import test from 'node:test'
import assert from 'node:assert/strict'
import { workspaceSearchSchema } from '../src/lib/search.ts'

test('missing and malformed URL modes safely resolve to write', () => {
  for (const search of [{}, { mode: 'unexpected' }, { mode: ['code'] }, { mode: null }]) {
    assert.deepEqual(workspaceSearchSchema.parse(search), { mode: 'write' })
  }
})

test('valid modes survive validation; unknown URL data is discarded', () => {
  assert.deepEqual(workspaceSearchSchema.parse({ mode: 'code', prompt: 'do not propagate' }), { mode: 'code' })
})
