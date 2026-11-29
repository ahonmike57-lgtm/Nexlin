import { describe, expect, it, vi } from "vitest"

const { dbMock, getSessionMock } = vi.hoisted(() => ({
  dbMock: {
    $extends: vi.fn((ext: any) => ext),
    platformAdmin: {
      findUnique: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
  },
  getSessionMock: vi.fn(),
}))

vi.mock("@/lib/db", () => ({
  db: dbMock,
}))

vi.mock("@/lib/auth", () => ({
  getSession: getSessionMock,
}))

import { tenantDb } from "@/lib/tenant"
import { checkPermission, requirePlatformAuth, requireTenantAuth } from "@/lib/permissions"

describe("tenantDb and permission guards", () => {
  it("injects agencyId and deletedAt: null on filterable soft-delete queries", async () => {
    const ext = tenantDb("agency_1") as any
    const handler = ext.query.$allModels.$allOperations
    const spyQuery = vi.fn(async (a: any) => a)

    const result = await handler({
      model: "Contact",
      operation: "findMany",
      args: { where: { email: "lead@example.com" } },
      query: spyQuery,
    })

    expect(result.where).toEqual({
      email: "lead@example.com",
      agencyId: "agency_1",
      deletedAt: null,
    })
  })

  it("forces agencyId on create/createManyAndReturn, strips agencyId in updateMany/upsert, and protects unique reads", async () => {
    const ext = tenantDb("agency_1") as any
    const handler = ext.query.$allModels.$allOperations

    const created = await handler({
      model: "Deal",
      operation: "create",
      args: { data: { title: "Enterprise Plan", agencyId: "spoofed_agency" } },
      query: async (a: any) => a,
    })
    expect(created.data.agencyId).toBe("agency_1")

    const batchCreated = await handler({
      model: "Deal",
      operation: "createManyAndReturn",
      args: { data: [{ title: "A", agencyId: "spoofed" }] },
      query: async (a: any) => a,
    })
    expect(batchCreated.data[0].agencyId).toBe("agency_1")

    const updatedMany = await handler({
      model: "Workflow",
      operation: "updateMany",
      args: { where: { id: "wf_1" }, data: { name: "Ok", agencyId: "victim_agency" } },
      query: async (a: any) => a,
    })
    expect(updatedMany.where.agencyId).toBe("agency_1")
    expect(updatedMany.data).not.toHaveProperty("agencyId")

    const upserted = await handler({
      model: "AiSettings",
      operation: "upsert",
      args: {
        where: { id: "ai_1" },
        create: { provider: "openai", agencyId: "spoofed" },
        update: { provider: "anthropic", agencyId: "victim_agency" },
      },
      query: async (a: any) => a,
    })
    expect(upserted.where.agencyId).toBe("agency_1")
    expect(upserted.create.agencyId).toBe("agency_1")
    expect(upserted.update).not.toHaveProperty("agencyId")

    const crossTenant = await handler({
      model: "Contact",
      operation: "findUnique",
      args: { where: { id: "c_2" } },
      query: async () => ({ id: "c_2", agencyId: "agency_2", deletedAt: null }),
    })
    expect(crossTenant).toBeNull()

    await expect(
      handler({
        model: "Contact",
        operation: "findUniqueOrThrow",
        args: { where: { id: "c_2" }, select: { id: true } },
        query: async () => ({ id: "c_2", agencyId: "agency_2", deletedAt: null }),
      })
    ).rejects.toThrow(/Record not found/)

    const trashed = await handler({
      model: "Contact",
      operation: "findUnique",
      args: { where: { id: "c_1" } },
      query: async () => ({ id: "c_1", agencyId: "agency_1", deletedAt: new Date() }),
    })
    expect(trashed).toBeNull()
  })

  it("throws on unsafe unique update/delete in tenantDb", async () => {
    const ext = tenantDb("agency_1") as any
    const handler = ext.query.$allModels.$allOperations

    await expect(
      handler({
        model: "Contact",
        operation: "update",
        args: { where: { id: "c_1" }, data: {} },
        query: vi.fn(),
      })
    ).rejects.toThrow(/cannot be tenant-scoped safely/)
  })

  it("enforces live DB tenant verification, Read-Only blocking, checkPermission(Owner), and impersonation isolation", async () => {
    getSessionMock.mockResolvedValueOnce(null)
    expect(await requireTenantAuth("user")).toEqual({
      authorized: false,
      error: "Forbidden",
      status: 403,
    })

    // Live DB confirms Team Member cannot elevate to admin
    getSessionMock.mockResolvedValueOnce({
      user: { id: "u_1", role: "Agency Admin", agencyId: "agency_1" },
    })
    dbMock.user.findUnique.mockResolvedValueOnce({
      agencyId: "agency_1",
      role: "Team Member",
      agency: { status: "active" },
    })
    expect(await requireTenantAuth("admin")).toEqual({
      authorized: false,
      error: "Forbidden",
      status: 403,
    })

    // Read Only user cannot invoke member write operations
    getSessionMock.mockResolvedValueOnce({
      user: { id: "u_ro", role: "Read Only", agencyId: "agency_1" },
    })
    dbMock.user.findUnique.mockResolvedValueOnce({
      agencyId: "agency_1",
      role: "Read Only",
      agency: { status: "active" },
    })
    const roRes = await requireTenantAuth("member")
    expect(roRes.authorized).toBe(false)

    // Suspended agency is denied access immediately despite valid JWT
    getSessionMock.mockResolvedValueOnce({
      user: { id: "u_1", role: "Agency Owner", agencyId: "agency_1" },
    })
    dbMock.user.findUnique.mockResolvedValueOnce({
      agencyId: "agency_1",
      role: "Agency Owner",
      agency: { status: "suspended" },
    })
    expect(await requireTenantAuth("user")).toEqual({
      authorized: false,
      error: "Workspace access suspended",
      status: 403,
    })

    // checkPermission("Agency Owner") properly enforces admin privilege
    getSessionMock.mockResolvedValueOnce({
      user: { id: "u_2", role: "Team Member", agencyId: "agency_1" },
    })
    dbMock.user.findUnique.mockResolvedValueOnce({
      agencyId: "agency_1",
      role: "Team Member",
      agency: { status: "active" },
    })
    expect(await checkPermission("agency_1", "Agency Owner")).toBe(false)

    // Impersonating Platform Admin gets tenant context but is denied platform endpoints
    getSessionMock.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: "owner",
        isPlatformAdmin: true,
        isImpersonating: true,
        agencyId: "agency_target",
      },
    })
    dbMock.platformAdmin.findUnique.mockResolvedValueOnce({
      status: "active",
      role: "owner",
    })
    const tenantAuth = await requireTenantAuth("admin")
    expect(tenantAuth.authorized).toBe(true)
    if (tenantAuth.authorized) {
      expect(tenantAuth.agencyId).toBe("agency_target")
      expect(tenantAuth.isImpersonating).toBe(true)
    }

    getSessionMock.mockResolvedValueOnce({
      user: {
        id: "admin_1",
        role: "owner",
        isPlatformAdmin: true,
        isImpersonating: true,
        agencyId: "agency_target",
      },
    })
    expect(await requirePlatformAuth(["owner"])).toEqual({
      authorized: false,
      error: "Forbidden",
      status: 403,
    })
  })
})
