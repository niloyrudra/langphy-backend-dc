import { redis } from "../config/redis.js";
import { decodeJwt } from "@langphy/shared";

const BLACKLIST_PREFIX = "token:blacklist:";

/**
 * Add a token to the blacklist with TTL matching its remaining validity.
 * Returns true if added, false if token was invalid or already expired.
 */
export async function revokeToken(token: string): Promise<boolean> {
    const decoded = decodeJwt<{ exp?: number; jti?: string }>(token);
    if (!decoded || !decoded.exp) {
        return false;
    }

    const now = Math.floor(Date.now() / 1000);
    const ttl = decoded.exp - now;
    if (ttl <= 0) {
        return false;
    }

    const key = `${BLACKLIST_PREFIX}${token}`;
    await redis.set(key, "1", "EX", ttl);
    return true;
}

/**
 * Check if a token is blacklisted.
 */
export async function isTokenBlacklisted(token: string): Promise<boolean> {
    const key = `${BLACKLIST_PREFIX}${token}`;
    const result = await redis.get(key);
    return result === "1";
}

/**
 * Revoke all tokens for a user (by adding a user-level revocation marker).
 * This is more efficient than tracking individual JWT IDs.
 */
export async function revokeAllUserTokens(userId: string): Promise<void> {
    const key = `token:revoked:user:${userId}`;
    await redis.set(key, String(Date.now()), "EX", 86400 * 30);
}

/**
 * Check if all tokens for a user have been revoked.
 */
export async function areUserTokensRevoked(userId: string, tokenIssuedAt: number): Promise<boolean> {
    const key = `token:revoked:user:${userId}`;
    const revokedAt = await redis.get(key);
    if (!revokedAt) return false;
    return parseInt(revokedAt, 10) > tokenIssuedAt * 1000;
}