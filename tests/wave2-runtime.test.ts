import crypto from "crypto"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const {
  dbMock,
  requireTenantAuthMock,
  requirePlatformAuthMock,
} = vi.hoisted(() => ({
  dbMock: {
    agency: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    tenantApp: {
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    impersonationLog: {
      create: vi.fn(),
    },
    contact: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    suppressionList: {
      upsert: vi.fn(),
    },
    $transaction: vi.fn(async (cb: (tx: any) => any) => cb(dbMock)),
  },
  requireTenantAuthMock: vi.fn(),
  requirePlatformAuthMock: vi.fn(),
}))

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(async () => null) }))
vi.mock("@/lib/permissions", () => ({
  requireTenantAuth: requireTenantAuthMock,
  requirePlatformAuth: requirePlatformAuthMock,
}))
vi.mock("@/lib/pusher", () => ({ pusherServer: { trigger: vi.fn(async () => {}) } }))

import {
  executeWorkflowEngine,
  cronReviewRequests,
  cronUsageRebillingSync,
  bulkImportContactsJob,
  cronPublishScheduledSocialPosts,
  cronDailyDunningChecker,
  cronMonthlyTrashPruning,
} from "@/lib/inngest/functions"
import { computeTotp, verifyTotpCode } from "@/lib/totp"
import { checkRateLimit } from "@/lib/rate-limit"
import { generateReportHtml } from "@/lib/pdf-report-generator"
import { generateArticleSchema, generateLocalBusinessSchema } from "@/lib/schema-markup"
import { installApp } from "@/app/actions/marketplace"
import { getPlatformRevenueMetrics } from "@/app/actions/platform-admin"
import { reassignTenantAdmin } from "@/app/actions/tenants"
import { POST as aiStreamPOST } from "@/app/api/ai/stream/route"
import { POST as emailEventsPOST } from "@/app/api/webhooks/email/events/route"

describe("Wave 2 runtime engines, compliance & high-severity fixes", () => {
  const origEnv = { ...process.env }
  const origFetch = globalThis.fetch

  beforeEach(() => {
    process.env = { ...origEnv }
    vi.clearAllMocks()
    requireTenantAuthMock.mockResolvedValue({
      authorized: true,
      agencyId: "agency_1",
      userId: "user_1",
      userRole: "Agency Admin",
      isTenantAdmin: true,
      isReadOnly: false,
      isImpersonating: false,
      session: { user: { id: "user_1", isPlatformAdmin: false } },
    })
    requirePlatformAuthMock.mockResolvedValue({
      authorized: true,
      admin: { id: "pa_1", email: "owner@nexlin.io", role: "owner" },
      role: "owner",
    })
  })

  afterEach(() => {
    process.env = origEnv
    globalThis.fetch = origFetch
    vi.useRealTimers()
  })

  it("registers non-empty v4 triggers on all 7 Inngest functions", () => {
    const fns = [
      executeWorkflowEngine,
      cronReviewRequests,
      cronUsageRebillingSync,
      bulkImportContactsJob,
      cronPublishScheduledSocialPosts,
      cronDailyDunningChecker,
      cronMonthlyTrashPruning,
    ]

    for (const fn of fns) {
      const opts = (fn as unknown as { opts?: { triggers?: unknown } }).opts
      expect(opts?.triggers).toBeTruthy()
      const triggerList = Array.isArray(opts?.triggers) ? opts.triggers : [opts?.triggers]
      expect(triggerList.length).toBeGreaterThan(0)
    }
  })

  it("rejects empty or undersized Base32 TOTP secrets", () => {
    expect(computeTotp("", 123456)).toBe("")
    expect(computeTotp("!!!INVALID!!!", 123456)).toBe("")
    expect(computeTotp("JBSWY3DP", 123456)).toBe("") // only 5 bytes (< 10)
    expect(verifyTotpCode("", "000000")).toBe(false)
  })

  it("preserves 15-minute rate-limit windows across the 5-minute cleanup interval", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-11-29T00:00:00Z"))

    const key = "wave2-long-window-test"
    expect(checkRateLimit(key, { maxRequests: 1, windowSeconds: 900 }).allowed).toBe(true)

    vi.advanceTimersByTime(6 * 60 * 1000)
    expect(checkRateLimit(key, { maxRequests: 1, windowSeconds: 900 }).allowed).toBe(false)

    vi.advanceTimersByTime(10 * 60 * 1000)
    expect(checkRateLimit(key, { maxRequests: 1, windowSeconds: 900 }).allowed).toBe(true)
  })

  it("escapes HTML and </script> XSS payloads in PDF reports and JSON-LD schema markup", () => {
    const html = generateReportHtml('<script>alert("xss")</script>', {
      totalLeads: 10,
      totalDealsWon: 2,
      totalRevenue: 5000,
      conversionRate: 20,
    })
    expect(html).not.toContain('<script>alert("xss")</script>')
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;")

    const bizSchema = generateLocalBusinessSchema({
      name: '</script><script>alert(1)</script>',
      url: "https://example.com",
    })
    expect(bizSchema).not.toContain("</script>")
    expect(bizSchema).toContain("\\u003c/script\\u003e")

    const articleSchema = generateArticleSchema({
      title: "</script><img src=x>",
      description: "Desc",
      url: "https://example.com",
      author: "A & B",
      datePublished: "2026-11-29",
    })
    expect(articleSchema).not.toContain("</script>")
    expect(articleSchema).toContain("\\u0026")
  })

  it("encrypts and masks secrets in installApp and requires admin role", async () => {
    process.env.ENCRYPTION_KEY = "test-encryption-key-wave2"
    dbMock.tenantApp.create.mockResolvedValueOnce({
      id: "ta_1",
      agencyId: "agency_1",
      appId: "app_1",
      config: "encrypted_blob",
    })

    const res = await installApp("app_1", { apiKey: "secret_xyz" })
    expect(requireTenantAuthMock).toHaveBeenCalledWith("admin")
    expect(res.success).toBe(true)
    expect(res.install?.config).toBe("***ENCRYPTED***")
    const createCall = dbMock.tenantApp.create.mock.calls[0][0]
    expect(createCall.data.config).not.toContain("secret_xyz")
  })

  it("blocks developer role on getPlatformRevenueMetrics and blocks cross-tenant admin hijack", async () => {
    requirePlatformAuthMock.mockResolvedValueOnce({
      authorized: false,
      error: "Forbidden",
      status: 403,
    })
    const revRes = await getPlatformRevenueMetrics()
    expect(revRes.success).toBe(false)
    expect(requirePlatformAuthMock).toHaveBeenCalledWith(["owner"])

    dbMock.agency.findUnique.mockResolvedValueOnce({ id: "agency_target", name: "Target" })
    dbMock.user.findUnique.mockResolvedValueOnce({
      id: "u_other",
      agencyId: "agency_other",
      name: "Other Owner",
    })
    const hijackRes = await reassignTenantAdmin({
      agencyId: "agency_target",
      newAdminEmail: "other@tenant.com",
      newAdminName: "Hijack",
      reason: "Test",
    })
    expect(hijackRes.success).toBe(false)
    expect(hijackRes.error).toMatch(/another agency/i)
    expect(dbMock.user.update).not.toHaveBeenCalled()
  })

  it("authenticates /api/ai/stream as tenant member and sends x-goog-api-key header instead of URL param", async () => {
    process.env.GEMINI_API_KEY = "gemini_secret_key_123"
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    )
    globalThis.fetch = fetchMock as typeof fetch

    const req = new NextRequest("https://nexlin-virid.vercel.app/api/ai/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Write a 1-line greeting" }),
    })

    const res = await aiStreamPOST(req)
    expect(res.status).toBe(200)
    expect(requireTenantAuthMock).toHaveBeenCalledWith("member")
    const [fetchedUrl, fetchedInit] = fetchMock.mock.calls[0]
    expect(String(fetchedUrl)).not.toContain("gemini_secret_key_123")
    expect(String(fetchedUrl)).not.toContain("?key=")
    expect((fetchedInit as RequestInit).headers).toMatchObject({
      "x-goog-api-key": "gemini_secret_key_123",
    })
  })

  it("skips unscoped unsubscribe fan-out across agencies in /api/webhooks/email/events", async () => {
    const secret = "whsec_" + Buffer.from("email_webhook_secret").toString("base64")
    process.env.RESEND_WEBHOOK_SECRET = secret
    const svixId = "msg_123"
    const svixTs = String(Math.floor(Date.now() / 1000))
    const rawBody = JSON.stringify({
      type: "email.unsubscribed",
      data: { email: "shared@example.com" },
    })
    const secretBytes = Buffer.from(secret.replace(/^whsec_/, ""), "base64")
    const sig = crypto
      .createHmac("sha256", secretBytes)
      .update(`${svixId}.${svixTs}.${rawBody}`)
      .digest("base64")

    const req = new NextRequest("https://nexlin-virid.vercel.app/api/webhooks/email/events", {
      method: "POST",
      headers: {
        "svix-id": svixId,
        "svix-timestamp": svixTs,
        "svix-signature": `v1,${sig}`,
      },
      body: rawBody,
    })

    const res = await emailEventsPOST(req)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({
      success: true,
      skipped: "missing_agency_scope_for_unsubscribe",
    })
    expect(dbMock.contact.findMany).not.toHaveBeenCalled()
  })
})
