import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync } from 'node:fs'
import { metalCutoutUrl, migrateMetalCutouts } from '../src/lib/catalog/metal-cutout-images.mjs'

const items = JSON.parse(readFileSync('src/data/metal-catalog.json', 'utf8'))
const sources = items.map(item => item.image)

test('every metal catalog source has a corresponding transparent image', () => {
  for (const source of sources) {
    const url = metalCutoutUrl(source)
    assert.notEqual(url, source)
    assert.ok(existsSync('public' + url), url)
    const data = readFileSync('public' + url)
    assert.equal(data.toString('ascii', 0, 4), 'RIFF')
    assert.equal(data.toString('ascii', 8, 12), 'WEBP')
    // Extended WebP stores the alpha flag in VP8X.
    assert.equal(data.toString('ascii', 12, 16), 'VP8X')
    assert.ok(data[20] & 0x10, url)
  }
  assert.equal(metalCutoutUrl('/uploads/custom.webp'), '/uploads/custom.webp')
})

test('migrates existing product and case images and the default category cover', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE app_state (key TEXT PRIMARY KEY, payload TEXT NOT NULL)')
  const put = db.prepare('INSERT INTO app_state VALUES (?, ?)')
  const get = db.prepare('SELECT payload FROM app_state WHERE key = ?')
  const source = sources[0]
  put.run('catalog', JSON.stringify({
    categories: [{ id: 'metal-catalog-root', image: { url: '/images/catalog/metal-sculpture-eagle.webp' } }],
    products: [{ images: [{ url: source }, { url: '/uploads/custom.webp' }], variants: [{ images: [{ url: source }] }] }],
  }))
  put.run('content:cases', JSON.stringify({ cases: [{ coverImage: { url: source } }] }))
  try {
    migrateMetalCutouts(db, sources)
    const catalog = JSON.parse(get.get('catalog').payload)
    assert.equal(catalog.categories[0].image.url, '/images/metal-cutouts/022-orel-na-kamne.webp')
    assert.equal(catalog.products[0].images[0].url, metalCutoutUrl(source))
    assert.equal(catalog.products[0].images[1].url, '/uploads/custom.webp')
    assert.equal(catalog.products[0].variants[0].images[0].url, metalCutoutUrl(source))
    assert.equal(JSON.parse(get.get('content:cases').payload).cases[0].coverImage.url, metalCutoutUrl(source))
    migrateMetalCutouts(db, sources)
    assert.deepEqual(JSON.parse(get.get('catalog').payload), catalog)
  } finally { db.close() }
})
