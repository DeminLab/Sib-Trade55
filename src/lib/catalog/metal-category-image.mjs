export const metalCategoryImage = {
  url: '/images/metal-cutouts/022-orel-na-kamne.webp',
  alt: 'Металлическая скульптура орла с расправленными крыльями',
}

/** @param {import('node:sqlite').DatabaseSync} db */
export function migrateMetalCategoryImage(db) {
  const marker = 'migration:metal-category-image:v1'
  const read = db.prepare('SELECT payload FROM app_state WHERE key = ?')
  if (read.get(marker)) return

  db.exec('BEGIN IMMEDIATE')
  try {
    if (!read.get(marker)) {
      const row = read.get('catalog')
      const catalog = row ? JSON.parse(String(row.payload)) : null
      const category = catalog?.categories?.find((/** @type {{id: string}} */ item) => item.id === 'metal-catalog-root')
      if (!category) { db.exec('COMMIT'); return }
      // Keep any image already selected in the admin panel.
      if (!category.image?.url?.trim()) {
        category.image = { ...metalCategoryImage }
        db.prepare('UPDATE app_state SET payload = ? WHERE key = ?').run(JSON.stringify(catalog), 'catalog')
      }
      db.prepare('INSERT INTO app_state (key, payload) VALUES (?, ?)').run(marker, '1')
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
