import type { Request, Response } from "express";
import crypto from "crypto";
import { UserModel } from "../models/user.model.js";
import { RefreshTokenModel } from "../models/refresh-token.model.js";
import { OtpModel } from "../models/otp.model.js";
import { BadRequestError } from "../errors/bad-request-errors.js";
import { sendOtpEmail } from "../services/email.service.js";
import { pgPool } from "../db/index.js";
import { OutboxRepo } from "../repos/outbox.repo.js";
import type { PoolClient } from "pg";

/**
 * Signup is a 2-step flow:
 *
 *   POST /api/users/signup/request-otp   { email, password }
 *     → always returns the SAME success message whether the email is new or
 *       already registered (anti-enumeration).
 *     → only sends an email + writes the OTP row if the email is new.
 *
 *   POST /api/users/signup/verify-otp    { email, password, otp }
 *     → atomic OTP verify + user create + outbox event enqueue.
 *     → transactional: if any step fails, the user isn't created.
 */

// ─────────────────────────────────────────────────────────────────────────
// Step 1 — request OTP
// ─────────────────────────────────────────────────────────────────────────

export const requestOtpController = async (req: Request, res: Response) => {
    const { email, password } = req.body;

    // Quick validation of inputs that the controller itself relies on.
    // Route-level express-validator still handles structural checks
    // (length, format) before we get here.
    if (typeof email !== "string" || typeof password !== "string") {
        throw new BadRequestError("Email and password are required");
    }

    const existingUser = await UserModel.findByEmail(email);

    if (existingUser) {
        // Anti-enumeration: log internally, return identical response.
        // We deliberately do NOT call OtpModel.upsert or sendOtpEmail.
        console.info(
            `[signup.request-otp] duplicate email request suppressed: ${hashForLog(email)}`
        );
    } else {
        const otp = OtpModel.generateOtp();
        await OtpModel.upsert(email, otp);
        // Email failure is non-fatal — the user can request a resend.
        try {
            await sendOtpEmail(email, otp);
        } catch (emailErr) {
            console.error("[signup.request-otp] email send failed:", emailErr);
        }
    }

    // Identical response regardless of email's prior state.
    res.status(200).json({
        message: "Verification code sent to your email.",
    });
};

// ─────────────────────────────────────────────────────────────────────────
// Step 2 — verify OTP and create user (transactional)
// ─────────────────────────────────────────────────────────────────────────

export const verifyOtpController = async (req: Request, res: Response) => {
    const { email, password, otp, timezone } = req.body;

    if (typeof email !== "string" || typeof password !== "string" || typeof otp !== "string") {
        throw new BadRequestError("Email, password and otp are required");
    }

    // ─────────────────────────────────────────────────────────────────────
    // Everything — OTP verification, user INSERT, OTP cleanup, outbox
    // enqueue — happens in ONE transaction. If any step fails, NOTHING is
    // committed: no user without its user.registered.v1 event, no consumed
    // OTP without a user.
    //
    // (This was previously two tiers: the user INSERT + OTP cleanup ran on
    // the shared pool (autocommit) while only the outbox row was
    // transactional — so an outbox/COMMIT failure left a user with NO
    // event, breaking downstream provisioning. C2 regression.)
    // ─────────────────────────────────────────────────────────────────────
    const client: PoolClient = await pgPool.connect();
    try {
        await client.query("BEGIN");

        // Race guard: another verify-otp may have created the user between
        // the client's request and this transaction.
        const existing = await client.query(
            `SELECT id FROM lp_users WHERE email = $1`,
            [email]
        );
        if (existing.rowCount && existing.rowCount > 0) {
            await client.query("ROLLBACK");
            throw new BadRequestError("Email in use");
        }

        // Atomic OTP verify + mark-used inside the tx (row lock). A
        // concurrent verify-otp for the same email blocks here and then
        // sees used=true → fails.
        const valid = await OtpModel.verifyInTx(client, email, otp);
        if (!valid) {
            await client.query("ROLLBACK");
            throw new BadRequestError("Invalid or expired verification code.");
        }

        // INSERT and enqueue on the SAME transaction client.
        const user = await UserModel.createInTx(client, email, password, "email");
        await OtpModel.cleanupInTx(client, email);

        const eventId = crypto.randomUUID();
        await OutboxRepo.enqueue(client, {
            event_id: eventId,
            event_type: "user.registered.v1",
            event_version: 1,
            occurred_at: new Date(),
            user_id: user.id,
            payload: {
                email,
                provider: "email",
                // Optional IANA timezone reported by the client. Spread
                // conditionally so the field stays absent (rather than
                // null/undefined) when the client didn't provide one —
                // keeping the payload shape clean for downstream
                // consumers.
                ...(typeof timezone === "string" && timezone.length > 0
                    ? { timezone }
                    : {}),
            },
        });

        await client.query("COMMIT");

        // Issue a refresh token so the client can obtain new access tokens
        // without re-entering credentials when the access token expires.
        const { token: refreshToken } = await RefreshTokenModel.create(
            user.id,
            30 * 24 * 60 * 60 // 30 days
        );

        res.status(201).json({
            message: "Account created successfully!",
            user: { id: user.id, email: user.email, created_at: user.created_at },
            refreshToken,
        });
    } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
    } finally {
        client.release();
    }
};

// Hash for logging so we don't write plaintext email to logs.
function hashForLog(s: string): string {
    return crypto.createHash("sha256").update(s).digest("hex").slice(0, 12);
}