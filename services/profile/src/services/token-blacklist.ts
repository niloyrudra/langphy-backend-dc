import { redis } from "../config/redis.js";
import { decodeJwt } from "@langphy/shared";

const BLACKLIST_PREFIX = "token:blacklist:";

/**
 * Check if a token is blacklisted.
 */
export async function isTokenBlacklisted(token: string): Promise<boolean> {
    const key = `${BLACKLIST_PREFIX}${token}`;
    const result = await redis.get(key);
    return result === "1";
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