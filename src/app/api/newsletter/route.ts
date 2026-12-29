import { NextResponse } from "next/server"
import { newsletterSchema } from "@/lib/validators"
import { safeJson } from "@/lib/requests/safe-json"

export async function POST(request: Request) {
  const input = await safeJson(request, 4096)
  if ("error" in input) return input.error
  const parsed = newsletterSchema.safeParse(input.data)
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Проверьте email" }, { status: 400 })
  return NextResponse.json({ message: "Подписка будет доступна после подключения backend-сервиса" }, { status: 503 })
}
