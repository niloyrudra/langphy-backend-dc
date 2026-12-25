import type { Request, Response } from "express";
import crypto from "crypto";
import { UserModel } from "../models/user.model.js";
import { PasswordResetTokenModel } from "../models/password-reset-token.model.js";
import { BadRequestError } from "../errors/bad-request-errors.js";
import { sendResetPasswordEmail } from "../services/email.service.js";

/**
 * Public forgot / reset password flow (login-screen initiated).
 *
 *   POST /api/users/forgot-password   { email }
   *     → always returns the SAME success message whether the email exists or
   *       not (anti-enumeration).
   *     → only mints a reset token + sends an email if the email is registered.
   *
   *   POST /api/users/reset-password  { email, token, password }
   *     → verifies the reset token (bcrypt + expiry + single-use), then
   *       atomically updates the user's password and marks the token used.
   *     → returns a generic "Invalid or expired reset token" error for any
   *       failure (unknown email, wrong token, expired token) to avoid
   *       email enumeration.
 */

// ─────────────────────────────────────────────────────────────────────────
// Step 1 — request a password reset code
// ─────────────────────────────────────────────────────────────────────────

export const forgotPasswordController = async (req: Request, res: Response) => {
    const { email } = req.body;

    if (typeof email !== "string") {
        throw new BadRequestError("Email is required");
    }

    const existingUser = await UserModel.findByEmail(email);

    if (existingUser) {
        const resetToken = PasswordResetTokenModel.generateToken();
        await PasswordResetTokenModel.upsert(email, resetToken);
        // Email failure is non-fatal — the user can request a resend.
        try {
            await sendResetPasswordEmail(email, resetToken);
        } catch (emailErr) {
            console.error("[forgot-password] email send failed:", emailErr);
        }
    } else {
        // Anti-enumeration: log internally, return identical response.
        console.info(
            `[forgot-password] reset requested for unknown email: ${hashForLog(email)}`
        );
    }

    // Identical response regardless of email's prior state.
    res.status(200).json({
        message: "If an account exists for this email, a password reset code has been sent.",
    });
};

// ─────────────────────────────────────────────────────────────────────────
// Step 2 — verify reset token and set new password
// ─────────────────────────────────────────────────────────────────────────

export const resetPasswordByTokenController = async (req: Request, res: Response) => {
    const { email, token, password } = req.body;

    if (typeof email !== "string" || typeof token !== "string" || typeof password !== "string") {
        throw new BadRequestError("Email, reset token and new password are required");
    }

    // Verify the reset token. This is atomic: bcrypt.compare + mark-used in
    // one shot, so a token can only be redeemed once. Returns false for any
    // of: unknown email, wrong token, expired token, already-used token.
    const valid = await PasswordResetTokenModel.verify(email, token);
    if (!valid) {
        // Generic error — never reveals whether the email or token was wrong.
        throw new BadRequestError("Invalid or expired reset token.");
    }

    // Set the new password. resetPasswordByEmail throws BadRequestError("User not found!")
    // if the email no longer exists (e.g. account deleted between steps).
    await UserModel.resetPasswordByEmail(email, password);

    res.status(200).json({
        message: "Password reset successfully!",
    });
};

// Hash for logging so we don't write plaintext email to logs.
function hashForLog(s: string): string {
    return crypto.createHash("sha256").update(s).digest("hex").slice(0, 12);
}
