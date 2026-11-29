import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { pusherServer } from "@/lib/pusher"
import { decryptConfig } from "@/lib/encryption"
import { deliverMessage } from "@/lib/messaging"
import { requireTenantAuth } from "@/lib/permissions"
import { verifyApiKeyForAgency, verifySharedSecret, verifyTwilioWebhookRequest } from "@/lib/webhooks"

export async function POST(req: Request) {
  try {
    let from = ""
    let to = ""
    let accountSid = ""
    let targetAgencyId = ""

    const contentType = req.headers.get("content-type") || ""

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await req.formData()
      const params: Record<string, string> = {}
      formData.forEach((value, key) => {
        params[key] = value.toString()
      })

      const signatureCheck = verifyTwilioWebhookRequest(req, params)
      if (!signatureCheck.valid) {
        return NextResponse.json(
          { success: false, error: signatureCheck.error || "Unauthorized" },
          { status: signatureCheck.status || 401 }
        )
      }

      from = (formData.get("From") as string) || ""
      to = (formData.get("To") as string) || ""
      accountSid = (formData.get("AccountSid") as string) || ""
    } else {
      const auth = await requireTenantAuth("user")
      const apiKeyAuth = auth.authorized
        ? null
        : await verifyApiKeyForAgency(req.headers.get("authorization"), [
            "messages:write",
            "telephony:write",
            "webhooks:write",
          ])
      const sharedSecret = process.env.TWILIO_WEBHOOK_SECRET || process.env.OMNICHANNEL_WEBHOOK_SECRET
      const sharedSecretValid = !auth.authorized && !apiKeyAuth
        ? verifySharedSecret(req.headers.get("x-webhook-secret"), sharedSecret)
        : false

      if (!auth.authorized && !apiKeyAuth && !sharedSecretValid) {
        return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 })
      }

      const json = await req.json().catch(() => ({}))
      from = json.from || json.From || ""
      to = json.to || json.To || ""
      accountSid = json.accountSid || json.AccountSid || ""

      if (auth.authorized && auth.agencyId) {
        targetAgencyId = auth.agencyId
      } else if (apiKeyAuth) {
        targetAgencyId = apiKeyAuth.agencyId
      }
    }

    if (!from) {
      return NextResponse.json({ success: false, error: "Missing sender phone number (From)" }, { status: 400 })
    }

    // Secure Agency Resolution for webhook callers: resolve strictly from destination number (To) or AccountSid
    if (!targetAgencyId && to) {
      const matchedNumber = await db.phoneNumber.findFirst({
        where: { OR: [{ number: to }, { number: `+${to.replace(/[^0-9]/g, "")}` }] },
        select: { agencyId: true }
      })
      if (matchedNumber) targetAgencyId = matchedNumber.agencyId
    }

    if (!targetAgencyId && accountSid) {
      const snapshots = await db.snapshot.findMany({
        where: { name: "channel_credentials" },
        select: { agencyId: true, description: true }
      })
      for (const s of snapshots) {
        if (!s.description) continue
        try {
          const creds = JSON.parse(decryptConfig(s.description)) as any
          if (creds.twilioSid === accountSid) {
            targetAgencyId = s.agencyId
            break
          }
        } catch {}
      }
    }

    if (!targetAgencyId) {
      return NextResponse.json({ success: false, error: "No matching agency found for incoming call" }, { status: 404 })
    }

    // 1. Check if Missed Call Text-Back is enabled for this agency
    const agent = await db.voiceAgent.findFirst({
      where: { agencyId: targetAgencyId, isActive: true }
    })

    const agency = await db.agency.findUnique({
      where: { id: targetAgencyId },
      select: { missedCallEnabled: true, missedCallMessage: true }
    })

    const isEnabled = agent?.missedCallEnabled || agency?.missedCallEnabled
    if (!isEnabled) {
      return NextResponse.json({ success: false, error: "Missed call text-back is not enabled for this agency." })
    }

    // 2. Find or create the active contact based on the phone number
    let contact = await db.contact.findFirst({
      where: { agencyId: targetAgencyId, phone: from, deletedAt: null }
    })

    if (!contact) {
      contact = await db.contact.create({
        data: {
          agencyId: targetAgencyId,
          firstName: "Caller",
          lastName: from.slice(-4),
          phone: from
        }
      })
      // Trigger new contact notification
      await pusherServer.trigger(`agency-${targetAgencyId}`, "notification", {
        id: Math.random().toString(),
        title: "New Lead (Missed Call)",
        body: `A new contact called from ${from}.`,
        type: "lead",
        createdAt: new Date(),
        read: false
      }).catch(() => {})
    }

    if (contact.dndEnabled) {
      return NextResponse.json({ success: true, skipped: "dnd" })
    }

    // 3. Find or create the SMS conversation
    let conversation = await db.conversation.findFirst({
      where: { agencyId: targetAgencyId, contactId: contact.id, channel: "sms" }
    })

    if (!conversation) {
      conversation = await db.conversation.create({
        data: {
          agencyId: targetAgencyId,
          contactId: contact.id,
          channel: "sms",
          aiAutoReply: agent?.missedCallAIFollowUp ?? false
        }
      })
    } else {
      await db.conversation.update({
        where: { id: conversation.id },
        data: { aiAutoReply: agent?.missedCallAIFollowUp ?? false, status: "open" }
      })
    }

    // 4. Actually dispatch outbound SMS via deliverMessage, then persist & notify
    const textBackMessage = agent?.missedCallMessage || agency?.missedCallMessage || "Hi, sorry we missed your call. How can we help?"
    const delivery = await deliverMessage({
      agencyId: targetAgencyId,
      channel: "sms",
      contact,
      content: textBackMessage,
    })

    await db.message.create({
      data: {
        conversationId: conversation.id,
        isOutbound: true,
        content: textBackMessage,
        status: delivery.ok ? "delivered" : "failed"
      }
    })

    // Trigger UI update for the inbox
    await pusherServer.trigger(`agency-${targetAgencyId}`, "chat_update", {
      conversationId: conversation.id
    }).catch(() => {})

    await pusherServer.trigger(`agency-${targetAgencyId}`, "notification", {
      id: Math.random().toString(),
      title: "Missed Call Auto-Reply Sent",
      body: `Sent to ${contact.firstName} (${from})`,
      type: "system",
      createdAt: new Date(),
      read: false
    }).catch(() => {})

    return NextResponse.json({ success: true, message: "Text-back triggered successfully" })

  } catch (error) {
    console.error("Missed call webhook error:", error)
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 })
  }
}
