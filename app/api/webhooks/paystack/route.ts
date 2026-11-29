import { NextResponse } from "next/server"
import crypto from "crypto"
import { db } from "@/lib/db"

export async function POST(req: Request) {
  const body = await req.text()
  const sig = req.headers.get("x-paystack-signature")?.trim() || ""
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim()

  if (!paystackSecret) {
    return new NextResponse("Paystack webhook verification not configured", { status: 503 })
  }

  // Constant-time Paystack HMAC-SHA512 signature verification
  const expectedHash = crypto.createHmac("sha512", paystackSecret).update(body).digest("hex")
  const sigBuf = Buffer.from(sig, "utf8")
  const expectedBuf = Buffer.from(expectedHash, "utf8")
  if (!sig || sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return new NextResponse("Invalid Signature", { status: 401 })
  }

  try {
    const event = JSON.parse(body)
    const eventId = event.data?.id ? String(event.data.id) : (event.data?.reference ? `paystack-${event.data.reference}` : null)

    if (eventId) {
      const existingEvent = await db.processedEvent.findUnique({
        where: { eventId }
      })
      if (existingEvent) {
        console.log(`[Paystack Webhook Idempotency] Event ${eventId} already processed. Returning cached success.`)
        return NextResponse.json({ received: true, deduplicated: true }, { status: 200 })
      }

      await db.processedEvent.create({
        data: { eventId, source: "paystack" }
      }).catch(() => {})
    }

    switch (event.event) {
      case "charge.success": {
        const data = event.data
        const agencyId = data.metadata?.agencyId
        if (agencyId) {
          const existing = await db.subscription.findFirst({ where: { agencyId } })
          if (existing) {
            await db.subscription.update({
              where: { id: existing.id },
              data: {
                status: "active",
                paystackCode: data.reference,
                paystackEmail: data.customer?.email,
                currentPeriodStart: new Date(),
                currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
              }
            })
          } else {
            await db.subscription.create({
              data: {
                agencyId,
                paymentProcessor: "paystack",
                paystackCode: data.reference,
                paystackEmail: data.customer?.email,
                status: "active",
                currentPeriodStart: new Date(),
                currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
              }
            })
          }
          console.log(`[Paystack] Subscription activated for agency: ${agencyId}`)
        }
        break
      }
      case "subscription.disable": {
        const sub = await db.subscription.findFirst({
          where: { paystackCode: event.data.subscription_code }
        })
        if (sub) {
          await db.subscription.update({ where: { id: sub.id }, data: { status: "cancelled" } })
          console.log(`[Paystack] Subscription cancelled for: ${sub.agencyId}`)
        }
        break
      }
      default:
        console.log(`[Paystack] Unhandled event type: ${event.event}`)
    }

    return new NextResponse(null, { status: 200 })
  } catch (error) {
    console.error("[Paystack] Webhook handler error:", error)
    return new NextResponse("Internal Server Error", { status: 500 })
  }
}
