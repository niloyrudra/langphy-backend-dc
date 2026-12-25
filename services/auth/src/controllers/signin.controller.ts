import type { Request, Response } from "express";
import { signJwt } from "@langphy/shared";
import { UserModel } from "../models/user.model.js";
import { RefreshTokenModel } from "../models/refresh-token.model.js";
import { Password } from "../services/password.js";
import { BadRequestError } from "../errors/bad-request-errors.js";
import { validationResult } from "express-validator";
import { RequestValidationError } from "../errors/request-validation-errors.js";
import { DeletedUsersRepo } from "../repos/deleted-users.repo.js";
import { redis } from "../config/redis.js";

/** Token TTL — short enough that a stolen token expires before a brute-force
 *  guessing attack against the JWT signing key becomes useful. */
const JWT_EXPIRES_IN = "1h";

// ── Progressive account lockout ──────────────────────────────────────────
// Tracks failed signin attempts per email (normalized lowercase) in Redis.
// After MAX_FAIL_BEFORE_LOCKOUT failures within a rolling 15-min window the
// account is locked for an escalating duration. On successful signin the
// counter is cleared. A locked account returns the same generic "Invalid
// credentials" message so no account-existence information is leaked.
const SIGNIN_FAIL_PREFIX = "signin:fail:";
const SIGNIN_LOCK_PREFIX = "signin:lock:";
const FAIL_WINDOW_SECONDS = 15 * 60; // 15-minute rolling window
const MAX_FAIL_BEFORE_LOCKOUT = 5;   // failures before first lockout
const LOCKOUT_BASE_SECONDS = 15 * 60; // first lockout: 15 minutes

function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

async function isAccountLocked(email: string): Promise<boolean> {
    try {
        const key = `${SIGNIN_LOCK_PREFIX}${normalizeEmail(email)}`;
        const remaining = await redis.get(key);
        return remaining !== null;
    } catch {
        // Redis unavailable — fail open (don't lock the account).
        return false;
    }
}

async function recordFailedSignin(email: string): Promise<void> {
    try {
        const norm = normalizeEmail(email);
        const failKey = `${SIGNIN_FAIL_PREFIX}${norm}`;
        const lockKey = `${SIGNIN_LOCK_PREFIX}${norm}`;

        const fails = await redis.incr(failKey);
        if (fails === 1) {
            await redis.expire(failKey, FAIL_WINDOW_SECONDS);
        }

        if (fails >= MAX_FAIL_BEFORE_LOCKOUT) {
            // Escalating lockout: 15m, 30m, 60m, 120m, …
            const lockoutCount = Math.floor((fails - 1) / MAX_FAIL_BEFORE_LOCKOUT);
            const lockoutSeconds = LOCKOUT_BASE_SECONDS * Math.pow(2, lockoutCount);
            await redis.set(lockKey, "1", "EX", lockoutSeconds);
        }
    } catch {
        // Redis unavailable — cannot track failures, but signin still works.
    }
}

async function clearFailedSignin(email: string): Promise<void> {
    try {
        const norm = normalizeEmail(email);
        await redis.del(
            `${SIGNIN_FAIL_PREFIX}${norm}`,
            `${SIGNIN_LOCK_PREFIX}${norm}`
        );
    } catch {
        // Redis unavailable — cannot clear state, non-fatal.
    }
}
// ─────────────────────────────────────────────────────────────────────────

export const signinController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) throw new RequestValidationError(errors.array());

    const { email, password } = req.body;

    // Check lockout BEFORE any user lookup so a locked account returns the
    // same generic message as an invalid credential — no enumeration via
    // lockout timing or message differences.
    if (await isAccountLocked(email)) {
        throw new BadRequestError("Invalid credentials");
    }

    const user = await UserModel.findByEmail(email);
    // Single generic "Invalid credentials" message — never leak whether
    // the email exists vs the password is wrong (anti-enumeration).
    if (!user || !user.password) {
        throw new BadRequestError("Invalid credentials");
    }

    if (await DeletedUsersRepo.exists(user.id)) {
        throw new BadRequestError("Invalid credentials");
    }

    const passwordMatch = await Password.compare(user.password, password);
    if (!passwordMatch) {
        await recordFailedSignin(email);
        throw new BadRequestError("Invalid credentials");
    }

    // Successful signin — clear any prior failure/lockout state for this
    // account so the next failed attempt starts from a clean slate.
    await clearFailedSignin(email);

    const userJwt = signJwt(
        {
            id: user.id,
            email: user.email,
            created_at: user.created_at,
        },
        { expiresIn: JWT_EXPIRES_IN }
    );

    // Issue a refresh token so the client can obtain new access tokens
    // without re-entering credentials when the access token expires.
    const { token: refreshToken } = await RefreshTokenModel.create(
        user.id,
        30 * 24 * 60 * 60 // 30 days
    );

    res.status(200).send({
        message: "Signin successful!",
        // Minimal public shape — matches verify-otp / social-auth responses.
        // The full row (which includes the bcrypt `password` column) used to
        // be spread here, leaking the password hash to every client (C1).
        user: {
            id: user.id,
            email: user.email,
            created_at: user.created_at,
        },
        token: userJwt,
        refreshToken,
    });
};