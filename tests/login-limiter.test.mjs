import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoginLimiter } from '../src/lib/auth/login-limiter.mjs'

test('login admission bounds concurrent, per-account and global work and resets after the window', () => {
  let time = 0
  const acquire = createLoginLimiter({ now: () => time, maxConcurrent: 1, maxPerEmail: 2, maxTotal: 3, windowMs: 100 })
  const release = acquire(' A@example.com ')
  assert.ok(release)
  assert.equal(acquire('b@example.com'), null)
  release(); release()
  acquire('a@example.com')()
  assert.equal(acquire('A@example.com'), null)
  acquire('b@example.com')()
  assert.equal(acquire('c@example.com'), null)
  time = 100
  const next = acquire('a@example.com')
  assert.ok(next)
  next()
})

test('login admission bounds the number of tracked identities', () => {
  const acquire = createLoginLimiter({ maxKeys: 1 })
  acquire('a@example.com')()
  assert.equal(acquire('b@example.com'), null)
})
