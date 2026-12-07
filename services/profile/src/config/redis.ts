import { Redis } from "ioredis";

/**
 * Single Redis client used for token blacklist validation.
 *
 * - Reads REDIS_URL (e.g. `redis://localhost:6379` or `rediss://...` for TLS).
 * - `lazyConnect: false` so connection errors surface during boot rather than
 *   at the first request.
 * - `enableOfflineQueue: true` so commands queue while connecting instead of failing.
 */
const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

export const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    enableOfflineQueue: true,
    lazyConnect: false,
});

redis.on("connect", () => {
    console.log("✅ Connected to Redis (profile)");
});

redis.on("error", (err: Error) => {
    console.error("[redis] error:", err.message);
});

/** Graceful close — call from shutdown handlers. */
export async function closeRedis(): Promise<void> {
    await redis.quit().catch(() => {});
}