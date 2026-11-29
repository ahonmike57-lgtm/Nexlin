import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const {
  dbMock,
  scopedDbMock,
  requireTenantAuthMock,
  requirePlatformAuthMock,
  cookiesMock,
  dnsLookupMock,
} = vi.hoisted(() => {
  const scoped = {
    deal: {
      create: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    contact: {
      findFirst: vi.fn(),
    },
    pipeline: {
      findFirst: vi.fn(),
    },
    snapshot: {
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
    campaign: {
      deleteMany: vi.fn(),
    },
    workflow: {
      updateMany: vi.fn(),
    },
  }
  return {
    scopedDbMock: scoped,
    dbMock: {
      $extends: vi.fn(() => scoped),
      auditLog: {
        findMany: vi.fn(),
        create: vi.fn(),
      },
      user: {
        findFirst: vi.fn(),
      },
      subAgency: {
        findFirst: vi.fn(),
      },
      funnel: {
        findUnique: vi.fn(),
      },
      contact: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      mediaFile: {
        create: vi.fn(),
        findFirst: vi.fn(),
        deleteMany: vi.fn(),
      },
      workflow: {
        findFirst: vi.fn(),
      },
    },
    requireTenantAuthMock: vi.fn(),
    requirePlatformAuthMock: vi.fn(),
    cookiesMock: {
      get: vi.fn(),
    },
    dnsLookupMock: vi.fn(),
  }
})

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookiesMock) }))
vi.mock("next-auth/middleware", () => ({ withAuth: (fn: unknown) => fn }))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(async () => null) }))
vi.mock("@/lib/permissions", () => ({
  requireTenantAuth: requireTenantAuthMock,
  requirePlatformAuth: requirePlatformAuthMock,
}))
vi.mock("@/lib/workflow-engine", () => ({
  triggerFormSubmissionWorkflowInternal: vi.fn(async () => {}),
  triggerWorkflowsInternal: vi.fn(async () => {}),
}))
vi.mock("@/app/actions/ai", () => ({
  generateAiReply: vi.fn(async () => ({ success: false, error: "unused" })),
}))
vi.mock("@/lib/encryption", async (importOriginal) => await importOriginal())
vi.mock("dns/promises", () => ({
  default: { lookup: dnsLookupMock },
  lookup: dnsLookupMock,
}))

import { isReservedAppPath } from "@/proxy"
import { getTenantAuditLogs } from "@/app/actions/tenant-audit"
import { resendTeamInvite } from "@/app/actions/settings"
import { createDeal } from "@/app/actions/deals"
import { submitLiveFunnelForm } from "@/app/actions/funnels"
import { uploadMediaFile, deleteMediaFile } from "@/app/actions/media"
import { deletePromptTemplate } from "@/app/actions/prompts"
import { deleteEmailTemplate } from "@/app/actions/email-templates"
import { updateWorkflow } from "@/app/actions/automations"
import { getActiveSubAccountId } from "@/app/actions/subaccounts"
import { decryptConfig, encryptConfig } from "@/lib/encryption"
import { assertSafeOutboundUrlWithDns } from "@/lib/ssrf-dns"
import { POST as stripeWebhookPOST } from "@/app/api/webhooks/stripe/route"
import { POST as paystackWebhookPOST } from "@/app/api/webhooks/paystack/route"
import { POST as installAppPOST } from "@/app/api/tenants/[tenantId]/apps/[appId]/install/route"
import { POST as inboundWorkflowPOST } from "@/app/api/v1/webhooks/inbound/[workflowId]/route"

describe("Wave 1 security hardening", () => {
  const origEnv = { ...process.env }

  beforeEach(() => {
    process.env = { ...origEnv }
    vi.clearAllMocks()
    cookiesMock.get.mockReturnValue(undefined)
    requireTenantAuthMock.mockResolvedValue({
      authorized: true,
      agencyId: "agency_a",
      userId: "user_a",
      userRole: "Agency Admin",
      isTenantAdmin: true,
      isReadOnly: false,
      isImpersonating: false,
    })
    requirePlatformAuthMock.mockResolvedValue({
      authorized: false,
      error: "Forbidden",
      status: 403,
    })
  })

  afterEach(() => {
    process.env = origEnv
  })

  it("reserves all dashboard route groups in proxy.ts against custom-domain auth bypass", () => {
    for (const path of [
      "/dashboard",
      "/crm/contacts",
      "/funnels/123",
      "/websites",
      "/forms",
      "/automations",
      "/chat",
      "/settings/team",
      "/platform",
    ]) {
      expect(isReservedAppPath(path)).toBe(true)
    }
    expect(isReservedAppPath("/landing-offer")).toBe(false)
  })

  it("scopes getTenantAuditLogs strictly to the caller agency and requires admin", async () => {
    dbMock.auditLog.findMany.mockResolvedValueOnce([])
    const res = await getTenantAuditLogs()
    expect(res.success).toBe(true)
    expect(requireTenantAuthMock).toHaveBeenCalledWith("admin")
    expect(dbMock.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { user: { agencyId: "agency_a" } },
      })
    )
  })

  it("blocks cross-tenant Marketplace app installation when actor is admin of another agency", async () => {
    const req = new Request("https://nexlin-virid.vercel.app/api/tenants/agency_b/apps/app_1/install", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: { token: "evil" } }),
    })

    const res = await installAppPOST(req, {
      params: Promise.resolve({ tenantId: "agency_b", appId: "app_1" }),
    })
    expect(res.status).toBe(403)
  })

  it("blocks unsigned Stripe webhooks and invalid Paystack signatures", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_123"
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_123"

    const missingSigReq = new NextRequest("https://nexlin-virid.vercel.app/api/webhooks/stripe", {
      method: "POST",
      body: JSON.stringify({ type: "invoice.payment_succeeded" }),
    })
    const missingSigRes = await stripeWebhookPOST(missingSigReq)
    expect(missingSigRes.status).toBe(400)

    delete process.env.STRIPE_WEBHOOK_SECRET
    const missingSecretRes = await stripeWebhookPOST(missingSigReq)
    expect(missingSecretRes.status).toBe(503)

    process.env.PAYSTACK_SECRET_KEY = "psk_test_123"
    const badPaystackReq = new Request("https://nexlin-virid.vercel.app/api/webhooks/paystack", {
      method: "POST",
      headers: { "x-paystack-signature": "0".repeat(128) },
      body: JSON.stringify({ event: "charge.success" }),
    })
    const badPaystackRes = await paystackWebhookPOST(badPaystackReq)
    expect(badPaystackRes.status).toBe(401)
  })

  it("fails closed on inbound workflow webhook when no API key or secret is configured", async () => {
    delete process.env.INBOUND_WEBHOOK_SECRET
    dbMock.workflow.findFirst.mockResolvedValueOnce({
      id: "wf_1",
      agencyId: "agency_a",
      status: "active",
      triggers: [{ type: "inbound_webhook", config: null }],
    })

    const req = new NextRequest("https://nexlin-virid.vercel.app/api/v1/webhooks/inbound/wf_1", {
      method: "POST",
      body: JSON.stringify({ email: "lead@example.com" }),
    })
    const res = await inboundWorkflowPOST(req, {
      params: Promise.resolve({ workflowId: "wf_1" }),
    })
    expect(res.status).toBe(401)
  })

  it("prevents resendTeamInvite from targeting Agency Owner or already-active users", async () => {
    dbMock.user.findFirst.mockResolvedValueOnce({
      id: "owner_1",
      email: "owner@example.com",
      role: "Agency Owner",
      passwordHash: "$2b$12$abc",
    })
    const ownerRes = await resendTeamInvite("owner_1")
    expect(ownerRes.success).toBe(false)
    expect(ownerRes.error).toMatch(/Agency Owner/i)

    dbMock.user.findFirst.mockResolvedValueOnce({
      id: "member_active",
      email: "active@example.com",
      role: "Team Member",
      passwordHash: "$2b$12$abc",
    })
    const activeRes = await resendTeamInvite("member_active")
    expect(activeRes.success).toBe(false)
    expect(activeRes.error).toMatch(/already activated/i)
  })

  it("blocks cross-tenant contactId in createDeal and stops mass assignment in updateWorkflow", async () => {
    scopedDbMock.contact.findFirst.mockResolvedValueOnce(null)
    const dealRes = await createDeal({
      title: "Hijack",
      value: 5000,
      stage: "lead",
      contactId: "victim_contact_id",
    })
    expect(dealRes.success).toBe(false)

    scopedDbMock.workflow.updateMany.mockResolvedValueOnce({ count: 1 })
    const wfRes = await updateWorkflow("wf_1", {
      name: "Clean Name",
      agencyId: "victim_agency",
    } as { name?: string })
    expect(wfRes.success).toBe(true)
    expect(scopedDbMock.workflow.updateMany).toHaveBeenCalledWith({
      where: { id: "wf_1" },
      data: { name: "Clean Name" },
    })
  })

  it("rejects draft funnels and omits CRM PII in submitLiveFunnelForm", async () => {
    dbMock.funnel.findUnique.mockResolvedValueOnce({
      id: "f_1",
      agencyId: "agency_a",
      subAgencyId: null,
      status: "draft",
    })
    const draftRes = await submitLiveFunnelForm("draft-site", { email: "lead@example.com" })
    expect(draftRes.success).toBe(false)

    dbMock.funnel.findUnique.mockResolvedValueOnce({
      id: "f_2",
      agencyId: "agency_a",
      subAgencyId: null,
      status: "published",
    })
    dbMock.contact.findFirst.mockResolvedValueOnce({
      id: "c_victim",
      firstName: "Secret",
      email: "lead@example.com",
      phone: "+15550001111",
      leadScore: 80,
    })
    dbMock.contact.update.mockResolvedValueOnce({
      id: "c_victim",
      firstName: "Secret",
      email: "lead@example.com",
    })
    const okRes = await submitLiveFunnelForm("live-site", { email: "lead@example.com" })
    expect(okRes.success).toBe(true)
    expect(okRes.data).toEqual({ submitted: true })
    expect(okRes.data).not.toHaveProperty("email")
    expect(okRes.data).not.toHaveProperty("phone")
  })

  it("blocks cross-tenant local /uploads paths in media.ts and protects overloaded Snapshots/Campaigns", async () => {
    const crossUpload = await uploadMediaFile("agency_a", {
      name: "victim.png",
      size: 100,
      type: "image/png",
      url: "/uploads/agency_b/secret.png",
    })
    expect(crossUpload.success).toBe(false)

    dbMock.mediaFile.findFirst.mockResolvedValueOnce({
      id: "m_1",
      agencyId: "agency_a",
      url: "/uploads/agency_b/secret.png",
    })
    dbMock.mediaFile.deleteMany.mockResolvedValueOnce({ count: 1 })
    const delRes = await deleteMediaFile("m_1")
    expect(delRes.success).toBe(true)

    scopedDbMock.snapshot.findFirst.mockResolvedValueOnce({
      id: "snap_creds",
      description: '{"type":"channel_credentials","twilioSid":"AC123"}',
    })
    const promptDelRes = await deletePromptTemplate("snap_creds")
    expect(promptDelRes.success).toBe(false)
    expect(scopedDbMock.snapshot.deleteMany).not.toHaveBeenCalled()

    scopedDbMock.campaign.deleteMany.mockResolvedValueOnce({ count: 0 })
    const emailDelRes = await deleteEmailTemplate("live_campaign_id")
    expect(emailDelRes.success).toBe(false)
    expect(scopedDbMock.campaign.deleteMany).toHaveBeenCalledWith({
      where: { id: "live_campaign_id", status: "template" },
    })
  })

  it("rejects truncated GCM tags in decryptConfig and blocks DNS-rebinding private IPs", async () => {
    process.env.ENCRYPTION_KEY = "super-strong-test-key"
    const ciphertext = encryptConfig("secret-value")
    expect(decryptConfig(ciphertext)).toBe("secret-value")

    const [ivHex, tagHex, bodyHex] = ciphertext.split(":")
    const truncated = `${ivHex}:${tagHex.slice(0, 8)}:${bodyHex}`
    expect(decryptConfig(truncated)).toBe("")

    dnsLookupMock.mockResolvedValueOnce([{ address: "169.254.169.254", family: 4 }])
    await expect(assertSafeOutboundUrlWithDns("https://rebind.example.com/hook")).rejects.toThrow(
      /private or loopback IP/i
    )
  })

  it("ignores unowned activeSubAccountId cookies in getActiveSubAccountId", async () => {
    cookiesMock.get.mockReturnValue({ value: "sub_foreign" })
    dbMock.subAgency.findFirst.mockResolvedValueOnce(null)
    expect(await getActiveSubAccountId()).toBeNull()
  })
})
