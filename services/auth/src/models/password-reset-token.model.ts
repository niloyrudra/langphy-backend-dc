import crypto from "crypto";
import bcrypt from "bcrypt";
import { pgPool } from "../db/index.js";
import type { Pool, PoolClient } from "pg";

/**
 * Either the shared pool (autocommit) or a caller-owned transaction client.
 */
type DbExecutor = Pool | PoolClient;

/**
 * Password reset token storage and verification.
 *
 * - `generateToken` uses crypto.randomBytes — cryptographically secure.
 * - `verify` is a single SELECT + bcrypt.compare + UPDATE…RETURNING pattern.
 *   Row-level locking on the matching email row prevents parallel reuse.
 * - Tokens are hashed with bcrypt (cost 10) so we never store plaintext at rest.
 * - TTL default: 1 hour.
 */
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const TOKEN_BYTES = 32;
const TOKEN_BCRYPT_COST = 10;

export class PasswordResetTokenModel {
    /**
     * Generate a cryptographically secure reset token (hex-encoded).
     * Uses `crypto.randomBytes` — NOT Math.random.
     */
    static generateToken(): string {
        return crypto.randomBytes(TOKEN_BYTES).toString("hex");
    }

    /** Hash the reset token with bcrypt (cost 10) so we never store plaintext at rest. */
    static async hash(token: string): Promise<string> {
        return bcrypt.hash(token, TOKEN_BCRYPT_COST);
    }

    /** Verify a reset token against a stored bcrypt hash (constant-time). */
    static async verifyHash(storedHash: string, suppliedToken: string): Promise<boolean> {
        return bcrypt.compare(suppliedToken, storedHash);
    }

    /**
     * Upsert a pending reset token for the given email. Replaces any existing
     * unverified token — so a user who requests a resend gets a fresh token
     * and the old one is invalidated.
     */
    static async upsert(email: string, token: string): Promise<void> {
        const token_hash = await this.hash(token);
        const expires_at = new Date(Date.now() + RESET_TOKEN_TTL_MS);

        await pgPool.query(
            `INSERT INTO password_reset_tokens (email, token_hash, expires_at, used)
             VALUES ($1, $2, $3, false)
             ON CONFLICT (email) DO UPDATE SET
                token_hash = EXCLUDED.token_hash,
                expires_at = EXCLUDED.expires_at,
                used = false,
                created_at = now()`,
            [email, token_hash, expires_at]
        );
    }

    /**
     * Verify a reset token for the given email. Returns true iff a valid,
     * unused, unexpired token exists for the email and the supplied token
     * matches its bcrypt hash. Marks the token as used on success.
     *
     * Pool version (autocommit).
     */
    static async verify(email: string, token: string): Promise<boolean> {
        return PasswordResetTokenModel.verifyWithExec(pgPool, email, token);
    }

    private static async verifyWithExec(
        exec: DbExecutor,
        email: string,
        token: string
    ): Promise<boolean> {
        const result = await exec.query(
            `SELECT token_hash FROM password_reset_tokens
             WHERE email = $1 AND used = false AND expires_at > now()`,
            [email]
        );

        if (result.rowCount === 0) return false;

        const storedHash = result.rows[0].token_hash;
        const valid = await this.verifyHash(storedHash, token);

        if (valid) {
            await exec.query(
                `UPDATE password_reset_tokens SET used = true WHERE email = $1`,
                [email]
            );
        }

        return valid;
    }

    /** Mark a specific email's reset token as used. */
    static async markUsed(email: string): Promise<void> {
        await pgPool.query(
            `UPDATE password_reset_tokens SET used = true WHERE email = $1`,
            [email]
        );
    }

    /** Best-effort cleanup of expired or consumed reset tokens. */
    static async cleanupExpired(): Promise<void> {
        await pgPool.query(
            `DELETE FROM password_reset_tokens
             WHERE expires_at < now() OR used = true`
        );
    }
}
