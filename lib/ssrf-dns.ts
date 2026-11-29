import "server-only"
import dns from "dns/promises"
import net from "net"
import { assertSafeOutboundUrl, isBlockedIpAddress } from "@/lib/ssrf"

/**
 * Resolves DNS for an outbound URL and rejects any hostname that resolves
 * to loopback, link-local, metadata, or private IP addresses.
 */
export async function assertSafeOutboundUrlWithDns(rawUrl: string): Promise<URL> {
  const safeUrl = assertSafeOutboundUrl(rawUrl)
  const host = safeUrl.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "")

  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new Error("Unsafe outbound URL blocked: private or loopback IP range not permitted")
    }
    return safeUrl
  }

  const resolved = await dns.lookup(host, { all: true })
  if (!resolved || resolved.length === 0) {
    throw new Error("Unsafe outbound URL blocked: DNS resolution failed")
  }

  for (const record of resolved) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error("Unsafe outbound URL blocked: hostname resolved to private or loopback IP")
    }
  }

  return safeUrl
}

/**
 * Executes an outbound HTTP fetch with static + DNS SSRF validation and redirect blocking.
 */
export async function safeOutboundFetch(
  rawUrl: string,
  init: RequestInit = {}
): Promise<Response> {
  const safeUrl = await assertSafeOutboundUrlWithDns(rawUrl)
  return fetch(safeUrl.toString(), {
    ...init,
    redirect: "error",
  })
}
