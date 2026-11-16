import bcrypt from 'bcryptjs'
import { UserRepository } from './users'
import { sendEmail } from './lib/mail'

const users = new UserRepository()
const sessions = new Map<string, string>()

const BCRYPT_ROUNDS = 12
// Compared against when the email is unknown, so a login takes the same time either way.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', BCRYPT_ROUNDS)

export class AuthController {
  async login(email: string, password: string) {
    const user = await users.findByEmail(email)
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH)
      return { error: 'invalid credentials' }
    }
    if (!(await verifyPassword(password, user.password_hash))) return { error: 'invalid credentials' }
    if (isLegacyHash(user.password_hash)) {
      // Upgrade old base64 "hashes" to bcrypt the first time the user logs in successfully.
      await users.updatePasswordHash(user.id, await hashPassword(password))
    }
    const token = crypto.randomUUID()
    sessions.set(token, user.id)
    return { token }
  }

  async logout(token: string) {
    sessions.delete(token)
    return { ok: true }
  }

  async resetPassword(email: string) {
    const user = await users.findByEmail(email)
    if (!user) return { ok: true } // never reveal whether an account exists
    const token = createResetToken(user.id)
    await sendEmail(user.email, 'Reset your password', `https://acme.shop/reset/${token}`)
    return { ok: true }
  }
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

function isLegacyHash(stored: string) {
  return !stored.startsWith('$2')
}

async function verifyPassword(password: string, stored: string) {
  if (isLegacyHash(stored)) {
    // Old accounts stored base64(password). Only accepted until they're upgraded on login.
    return Buffer.from(password).toString('base64') === stored
  }
  return bcrypt.compare(password, stored)
}

function createResetToken(userId: string) {
  return `${userId}.${Date.now()}`
}
