import { readSqliteCatalog, updateSqliteCatalog } from "@/lib/database/sqlite-store"
import type { Brand, Category, Product } from "@/types"

export interface CatalogData {
  products: Product[]
  categories: Category[]
  brands: Brand[]
  [key: string]: unknown
}

const retiredSaleCategoryId = "supplier-cat-383"
const retiredSaleProductIds = new Set([
  "supplier-prod-51964", "supplier-prod-56573", "supplier-prod-56574", "supplier-prod-56575",
  "supplier-prod-56576", "supplier-prod-56654", "supplier-prod-57430", "supplier-prod-57433",
  "supplier-prod-57435", "supplier-prod-57455", "supplier-prod-57460", "supplier-prod-57461",
  "supplier-prod-57462", "supplier-prod-57618", "supplier-prod-57621", "supplier-prod-59609",
  "supplier-prod-61269", "supplier-prod-61944", "supplier-prod-61948", "supplier-prod-61969",
  "supplier-prod-66154", "supplier-prod-66456", "supplier-prod-66458", "supplier-prod-66461",
  "supplier-prod-81882", "supplier-prod-81883", "supplier-prod-82411",
])

function isRetiredSaleProduct(product: Product) {
  return retiredSaleProductIds.has(product.id) ||
    product.categoryIds.includes(retiredSaleCategoryId) ||
    /распродаж|rasprodazh/i.test(`${product.name} ${product.slug}`)
}

function removeSaleItems(catalog: CatalogData): CatalogData {
  const products = catalog.products.filter((product) => !isRetiredSaleProduct(product))
  for (const product of products) {
    product.categoryIds = product.categoryIds.filter((categoryId) => categoryId !== retiredSaleCategoryId)
  }
  return {
    ...catalog,
    categories: catalog.categories.filter((category) => category.id !== retiredSaleCategoryId),
    products,
  }
}

export async function readCatalog() {
  const catalog = await readSqliteCatalog<CatalogData>()
  if (!catalog.categories.some((category) => category.id === retiredSaleCategoryId) &&
    !catalog.products.some(isRetiredSaleProduct)) return catalog
  return updateSqliteCatalog((current) => {
    Object.assign(current, removeSaleItems(current))
    return current
  })
}

export function updateCatalog<T>(update: (catalog: CatalogData) => T | Promise<T>) {
  return updateSqliteCatalog((catalog) => {
    catalog.categories = catalog.categories.filter((category) => category.id !== retiredSaleCategoryId)
    Object.assign(catalog, removeSaleItems(catalog))
    return update(catalog)
  })
}
