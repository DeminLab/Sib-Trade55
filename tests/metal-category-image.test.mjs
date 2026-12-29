import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { metalCategoryImage, migrateMetalCategoryImage } from '../src/lib/catalog/metal-category-image.mjs'

function makeStore(image) {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE app_state (key TEXT PRIMARY KEY, payload TEXT NOT NULL)')
  db.prepare('INSERT INTO app_state VALUES (?, ?)').run('catalog', JSON.stringify({
    categories: [{ id: 'metal-catalog-root', image }, { id: 'other', image: { url: '/other.webp' } }],
    products: [{ id: 'product' }],
  }))
  return db
}

function readCatalog(db) {
  return JSON.parse(db.prepare('SELECT payload FROM app_state WHERE key = ?').get('catalog').payload)
}

test('fills the missing metal category image without changing other data', () => {
  const db = makeStore(undefined)
  try {
    migrateMetalCategoryImage(db)
    const catalog = readCatalog(db)
    assert.deepEqual(catalog.categories[0].image, metalCategoryImage)
    assert.equal(catalog.categories[1].image.url, '/other.webp')
    assert.equal(catalog.products[0].id, 'product')
    assert.ok(existsSync(`public${metalCategoryImage.url}`))
  } finally { db.close() }
})

test('preserves an existing or subsequently edited category image', () => {
  const db = makeStore({ url: '/custom.webp', alt: 'Custom' })
  try {
    migrateMetalCategoryImage(db)
    assert.equal(readCatalog(db).categories[0].image.url, '/custom.webp')
    const catalog = readCatalog(db)
    delete catalog.categories[0].image
    db.prepare('UPDATE app_state SET payload = ? WHERE key = ?').run(JSON.stringify(catalog), 'catalog')
    migrateMetalCategoryImage(db)
    assert.equal(readCatalog(db).categories[0].image, undefined)
  } finally { db.close() }
})
