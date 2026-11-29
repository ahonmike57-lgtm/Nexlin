import { NextRequest } from "next/server"
import { requireTenantAuth } from "@/lib/permissions"
import { checkRateLimitAsync } from "@/lib/rate-limit"

export const maxDuration = 30

export async function POST(req: NextRequest) {
  try {
    const auth = await requireTenantAuth("member")
    if (!auth.authorized || !auth.agencyId) {
      return new Response(auth.error || "Unauthorized", { status: 401 })
    }

    const rateLimit = await checkRateLimitAsync(`ai-stream:${auth.userId}`, {
      maxRequests: 30,
      windowSeconds: 60,
    })

    if (!rateLimit.allowed) {
      return new Response(
        "Rate limit exceeded. Please wait a moment before sending more AI requests.",
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.resetInSeconds) },
        }
      )
    }

    const body = await req.json().catch(() => null)
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : ""
    const systemInstruction =
      typeof body?.systemInstruction === "string"
        ? body.systemInstruction.slice(0, 4000)
        : undefined

    if (!prompt || prompt.length > 16_000) {
      return new Response("Prompt must be between 1 and 16000 characters", { status: 400 })
    }

    const apiKey = (
      process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    )?.trim()
    if (!apiKey) {
      return new Response("AI service not configured", { status: 503 })
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:streamGenerateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: systemInstruction
            ? { parts: [{ text: systemInstruction }] }
            : undefined,
        }),
        signal: AbortSignal.timeout(30_000),
      }
    )

    if (!response.ok || !response.body) {
      return new Response("Failed to start AI stream", { status: response.status || 502 })
    }

    return new Response(response.body, {
      headers: { "Content-Type": "application/json" },
    })
  } catch (error) {
    console.error("AI Stream Endpoint Error:", error)
    return new Response("Streaming failed", { status: 500 })
  }
}
