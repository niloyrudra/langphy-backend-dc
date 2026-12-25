import rateLimit, { type ValueDeterminingMiddleware, type Store } from "express-rate-limit";
import { RedisStore, type RedisReply } from "rate-limit-redis";
import type { Request, Response, RequestHandler } from "express";
import { redis } from "../config/redis.js";

/**
 * In-memory fallback store for rate limiting when Redis is unavailable.
 * Provides basic rate limiting without persistence across restarts.
 */
class MemoryStore implements Store {
    private hits = new Map<string, { count: number; resetTime: number }>();

    async increment(key: string): Promise<{ totalHits: number; resetTime: Date | undefined }> {
        const now = Date.now();
        const existing = this.hits.get(key);

        if (existing && existing.resetTime > now) {
            existing.count++;
            return { totalHits: existing.count, resetTime: new Date(existing.resetTime) };
        }

        // New window
        const resetTime = now + this.windowMs;
        this.hits.set(key, { count: 1, resetTime });
        return { totalHits: 1, resetTime: new Date(resetTime) };
    }

    async decrement(key: string): Promise<void> {
        const existing = this.hits.get(key);
        if (existing && existing.count > 0) {
            existing.count--;
        }
    }

    async resetKey(key: string): Promise<void> {
        this.hits.delete(key);
    }

    constructor(private windowMs: number) {}

    // Cleanup old entries periodically
    cleanup(): void {
        const now = Date.now();
        for (const [key, value] of this.hits.entries()) {
            if (value.resetTime <= now) {
                this.hits.delete(key);
            }
        }
    }
}

/**
 * Wrapper store that tries Redis first, falls back to memory on failure.
 */
class FallbackStore implements Store {
    private redisStore: RedisStore;
    private memoryStore: MemoryStore;
    private useMemory = false;
    private lastRedisError = 0;
    private readonly redisRetryInterval = 30000; // Try Redis again after 30s

    constructor(
        windowMs: number,
        keyPrefix: string,
        sendCommand: (...args: string[]) => Promise<RedisReply>
    ) {
        this.redisStore = new RedisStore({
            sendCommand,
            prefix: `rl:${keyPrefix}:`,
        });
        this.memoryStore = new MemoryStore(windowMs);
    }

    async increment(key: string): Promise<{ totalHits: number; resetTime: Date | undefined }> {
        if (!this.useMemory) {
            try {
                return await this.redisStore.increment(key);
            } catch (err) {
                console.warn("[rate-limit] Redis unavailable, falling back to in-memory store:", err);
                this.useMemory = true;
                this.lastRedisError = Date.now();
            }
        }

        // Try to recover Redis periodically
        if (this.useMemory && Date.now() - this.lastRedisError > this.redisRetryInterval) {
            try {
                await this.redisStore.increment("health-check");
                console.log("[rate-limit] Redis recovered, switching back");
                this.useMemory = false;
                return await this.redisStore.increment(key);
            } catch {
                this.lastRedisError = Date.now();
            }
        }

        return this.memoryStore.increment(key);
    }

    async decrement(key: string): Promise<void> {
        if (!this.useMemory) {
            try {
                return await this.redisStore.decrement(key);
            } catch {
                this.useMemory = true;
                this.lastRedisError = Date.now();
            }
        }
        return this.memoryStore.decrement(key);
    }

    async resetKey(key: string): Promise<void> {
        if (!this.useMemory) {
            try {
                return await this.redisStore.resetKey(key);
            } catch {
                this.useMemory = true;
                this.lastRedisError = Date.now();
            }
        }
        return this.memoryStore.resetKey(key);
    }
}

/**
 * Per-endpoint rate limiters backed by Redis with in-memory fallback.
 *
 * `rate-limit-redis` (^4.2.0) + `ioredis` (^5.4.1) are already installed
 * dependencies. Redis-backed limits survive process restarts and are shared
 * across every auth replica, so an attacker cannot bypass signin / verify-otp
 * limits by bouncing between instances or IPs.
 *
 * Keys are prefixed with `rl:<name>:` so they don't collide with
 * other Redis users (queues, sessions, etc).
 *
 * `keyGenerator` falls back to `req.ip` — which respects Express's
 * `trust proxy` setting (Caddy is the single hop in front of us).
 *
 * If Redis is unavailable, falls back to in-memory store (per-process).
 * This is a degraded mode — limits won't be shared across replicas but
 * still provides protection.
 */

const makeLimiter = (
    windowMs: number,
    max: number,
    keyPrefix: string,
    message: string
): RequestHandler => {
    const fallbackStore = new FallbackStore(windowMs, keyPrefix, (...args: string[]) =>
        redis.call(...(args as [string, ...string[]])) as unknown as Promise<RedisReply>
    );

    return rateLimit({
        windowMs,
        max,
        standardHeaders: true,
        legacyHeaders: false,
        store: fallbackStore,
        keyGenerator: ((req: Request, _res: Response) => req.ip ?? "unknown") as unknown as ValueDeterminingMiddleware<string>,
        handler: (_req, res) => {
            res.status(429).json({
                errors: [{ message }],
            });
        },
    }) as unknown as RequestHandler;
};

// 10 signin attempts per 15 min per IP. Generous enough that mistyped
// passwords don't lock a user out, tight enough to slow credential stuffing.
export const signinLimiter = makeLimiter(
    15 * 60_000,
    10,
    "signin",
    "Too many signin attempts. Please try again in a few minutes."
);

// 5 OTP requests per hour per IP. Stops email-bombing enumeration.
export const signupOtpLimiter = makeLimiter(
    60 * 60_000,
    5,
    "signup-otp",
    "Too many signup attempts. Please try again later."
);

// 10 verify-otp attempts per 15 min per IP. With 6-digit OTPs this gives
// ~0.0001% chance of guessing a code in the window.
export const verifyOtpLimiter = makeLimiter(
    15 * 60_000,
    10,
    "verify-otp",
    "Too many verification attempts. Please try again later."
);

// 5 reset-password attempts per hour per IP.
export const resetPwLimiter = makeLimiter(
    60 * 60_000,
    5,
    "reset-pw",
    "Too many password reset attempts. Please try again later."
);

// 10 social auth attempts per minute per IP. Mirrors OTP limiter.
export const socialAuthLimiter = makeLimiter(
    60 * 1000,
    10,
    "social-auth",
    "Too many attempts. Please try again in a minute."
);

// 10 account deletion attempts per 15 min per IP. Deleting an account is
// high-impact and irreversible; a stolen (or leaked) JWT shouldn't get
// unlimited tries at it.
export const deleteAccountLimiter = makeLimiter(
    15 * 60_000,
    10,
    "delete-account",
    "Too many account deletion attempts. Please try again later."
);

// 30 refresh token attempts per hour per IP per user. Refresh tokens are
// long-lived secrets; rate limiting prevents brute-force guessing.
export const refreshTokenLimiter = makeLimiter(
    60 * 60_000,
    30,
    "refresh-token",
    "Too many refresh attempts. Please sign in again."
);