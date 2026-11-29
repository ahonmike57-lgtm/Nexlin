"use server"

import { db } from "@/lib/db"
import { checkRateLimitAsync } from "@/lib/rate-limit"
import bcrypt from "bcryptjs"

const BCRYPT_ROUNDS = 12
const MIN_PASSWORD_LENGTH = 8
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function registerUser(data: {
  firstName: string,
  lastName: string,
  company: string,
  email: string,
  password: string
}) {
  try {
    const email = data.email?.trim().toLowerCase()

    if (!email || !data.password) {
      return { success: false, error: "Email and password are required" }
    }

    if (!EMAIL_REGEX.test(email)) {
      return { success: false, error: "Please enter a valid email address" }
    }

    const rateLimit = await checkRateLimitAsync(`register:${email}`, {
      maxRequests: 5,
      windowSeconds: 900,
    })
    if (!rateLimit.allowed) {
      return { success: false, error: "Too many registration attempts. Please try again later." }
    }

    if (data.password.length < MIN_PASSWORD_LENGTH || data.password.length > 128) {
      return {
        success: false,
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and 128 characters`,
      }
    }

    const existingUser = await db.user.findUnique({
      where: { email }
    })

    if (existingUser) {
      return { success: false, error: "User already exists" }
    }

    const name = `${data.firstName} ${data.lastName}`.trim()

    // Hash on the server. The client must never be trusted to send a hash —
    // if it did, the hash itself would become the password.
    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS)

    const user = await db.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: "Agency Owner",
      }
    })

    return { success: true, data: { id: user.id } }
  } catch (error: any) {
    console.error("Registration error:", error)
    // Don't leak internal error text (Prisma errors can echo schema/connection details).
    return { success: false, error: "Failed to register" }
  }
}
