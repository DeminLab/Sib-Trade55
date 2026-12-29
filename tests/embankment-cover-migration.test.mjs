import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { migrateEmbankmentCover } from '../src/lib/portfolio/embankment-cover-migration.mjs'

function makeStore(url) {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE app_state (key TEXT PRIMARY KEY, payload TEXT NOT NULL)')
  const content = { cases: [
    { id: 'case-1', slug: 'blagoustroystvo-naberezhnoy', coverImage: { url }, title: 'Проект' },
    { id: 'case-2', slug: 'other', coverImage: { url } },
  ] }
  db.prepare('INSERT INTO app_state VALUES (?, ?)').run('content:cases', JSON.stringify(content))
  return db
}

function readCases(db) {
  return JSON.parse(db.prepare('SELECT payload FROM app_state WHERE key = ?').get('content:cases').payload).cases
}

test('updates only the legacy embankment cover once', () => {
  const old = '/api/catalog/media/images/products/park-bench-photo-01.webp'
  const db = makeStore(old)
  try {
    migrateEmbankmentCover(db)
    assert.equal(readCases(db)[0].coverImage.url, '/images/cases/embankment-promenade-bench.webp')
    assert.equal(readCases(db)[1].coverImage.url, old)
    const cases = readCases(db)
    cases[0].coverImage.url = '/custom.webp'
    db.prepare('UPDATE app_state SET payload = ? WHERE key = ?').run(JSON.stringify({ cases }), 'content:cases')
    migrateEmbankmentCover(db)
    assert.equal(readCases(db)[0].coverImage.url, '/custom.webp')
  } finally { db.close() }
})

test('preserves a custom administrator cover', () => {
  const db = makeStore('/custom.webp')
  try {
    migrateEmbankmentCover(db)
    assert.equal(readCases(db)[0].coverImage.url, '/custom.webp')
  } finally { db.close() }
})
