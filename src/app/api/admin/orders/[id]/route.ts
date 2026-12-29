import { NextResponse } from 'next/server'
import { z } from 'zod'
import { authorizeCatalogAdmin } from '@/lib/catalog/admin-api'
import { updateSqliteOrder } from '@/lib/database/sqlite-store'
import { safeJson } from '@/lib/requests/safe-json'
export const runtime = 'nodejs'
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await authorizeCatalogAdmin(); if (denied) return denied
  const input = await safeJson(request, 4096)
  if ("error" in input) return input.error
  const parsed = z.object({ status: z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']) }).safeParse(input.data)
  if (!parsed.success) return NextResponse.json({ message: 'Проверьте статус' }, { status: 400 })
  const order = await updateSqliteOrder((await ctx.params).id, parsed.data.status)
  return NextResponse.json(order ?? { message: 'Заказ не найден' }, { status: order ? 200 : 404, headers: { 'Cache-Control': 'private, no-store' } })
}
