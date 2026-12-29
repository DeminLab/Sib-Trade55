export function metalCutoutUrl(/** @type {string} */ url) {
  const match = /^\/images\/metal-catalog\/([a-z0-9-]+\.webp)$/.exec(url)
  return match ? `/images/metal-cutouts/${match[1]}` : url
}

/**
 * Replace only catalog-owned image URLs. Administrator uploads remain intact.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string[]} sources
 */
export function migrateMetalCutouts(db, sources) {
  const marker = 'migration:metal-cutouts:v1'
  const read = db.prepare('SELECT payload FROM app_state WHERE key = ?')
  if (read.get(marker)) return
  const known = new Set(sources)

  /** @param {unknown} value @returns {boolean} */
  function replace(value) {
    if (!value || typeof value !== 'object') return false
    if (Array.isArray(value)) return value.reduce((changed, item) => replace(item) || changed, false)
    const object = /** @type {Record<string, unknown>} */ (value)
    let changed = false
    if (typeof object.url === 'string' && known.has(object.url)) {
      object.url = metalCutoutUrl(object.url)
      changed = true
    }
    return Object.values(object).reduce((result, child) => replace(child) || result, changed)
  }

  db.exec('BEGIN IMMEDIATE')
  try {
    if (!read.get(marker)) {
      const write = db.prepare('UPDATE app_state SET payload = ? WHERE key = ?')
      for (const key of ['catalog', 'content:cases']) {
        const row = read.get(key)
        if (!row) continue
        const data = JSON.parse(String(row.payload))
        if (replace(data)) write.run(JSON.stringify(data), key)
      }
      const row = read.get('catalog')
      if (row) {
        const catalog = JSON.parse(String(row.payload))
        const category = catalog.categories?.find((/** @type {{id: string}} */ c) => c.id === 'metal-catalog-root')
        if (category?.image?.url === '/images/catalog/metal-sculpture-eagle.webp') {
          category.image.url = '/images/metal-cutouts/022-orel-na-kamne.webp'
          write.run(JSON.stringify(catalog), 'catalog')
        }
      }
      db.prepare('INSERT INTO app_state (key, payload) VALUES (?, ?)').run(marker, '1')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
