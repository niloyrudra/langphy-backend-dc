import { pgPool } from "../db/index.js";
import type { PoolClient } from "pg";
import crypto from "crypto";

export interface RefreshToken {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
  replaced_by_token_hash: string | null;
}

export class RefreshTokenModel {
  /** Hash a raw refresh token before storage (never store plaintext). */
  static hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  /** Generate a cryptographically random refresh token string. */
  static generateToken(): string {
    return crypto.randomBytes(48).toString("hex");
  }

  /**
   * Create a new refresh token for a user.
   * Returns the plaintext token (only time it's ever exposed) and the hash.
   */
  static async create(
    userId: string,
    expiresInSeconds: number
  ): Promise<{ token: string; tokenHash: string; expiresAt: Date }> {
    const token = RefreshTokenModel.generateToken();
    const tokenHash = RefreshTokenModel.hashToken(token);
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);

    const result = await pgPool.query<RefreshToken>(
      `INSERT INTO lp_refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, token_hash, expires_at, revoked_at, created_at, replaced_by_token_hash`,
      [userId, tokenHash, expiresAt]
    );

    return {
      token,
      tokenHash: result.rows[0].token_hash,
      expiresAt: result.rows[0].expires_at,
    };
  }

  /**
   * Find a valid (non-revoked, non-expired) refresh token by hash.
   * Returns null if not found, revoked, or expired.
   */
  static async findValidByHash(
    tokenHash: string
  ): Promise<RefreshToken | null> {
    const result = await pgPool.query<RefreshToken>(
      `SELECT id, user_id, token_hash, expires_at, revoked_at, created_at, replaced_by_token_hash
       FROM lp_refresh_tokens
       WHERE token_hash = $1
         AND revoked_at IS NULL
         AND expires_at > NOW()`,
      [tokenHash]
    );
    if (result.rowCount === 0) return null;
    return result.rows[0];
  }

  /**
   * Revoke a refresh token (mark revoked_at). Idempotent.
   */
  static async revoke(tokenHash: string): Promise<void> {
    await pgPool.query(
      `UPDATE lp_refresh_tokens
       SET revoked_at = COALESCE(revoked_at, NOW())
       WHERE token_hash = $1 AND revoked_at IS NULL`,
      [tokenHash]
    );
  }

  /**
   * Revoke all refresh tokens for a user (used on password change, signout everywhere, etc.).
   */
  static async revokeAllForUser(userId: string): Promise<void> {
    await pgPool.query(
      `UPDATE lp_refresh_tokens
       SET revoked_at = COALESCE(revoked_at, NOW())
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );
  }

  /**
   * Rotate a refresh token: revoke the old one and create a new one.
   * Returns the new plaintext token and user_id (only time plaintext is exposed).
   */
  static async rotate(
    oldTokenHash: string,
    expiresInSeconds: number
  ): Promise<{ token: string; tokenHash: string; userId: string; expiresAt: Date } | null> {
    // Verify the old token exists and is valid
    const existing = await RefreshTokenModel.findValidByHash(oldTokenHash);
    if (!existing) return null;

    // Revoke the old token
    await RefreshTokenModel.revoke(oldTokenHash);

    // Create the new one, linking it as a replacement
    const token = RefreshTokenModel.generateToken();
    const tokenHash = RefreshTokenModel.hashToken(token);
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);

    const result = await pgPool.query<RefreshToken>(
      `INSERT INTO lp_refresh_tokens (user_id, token_hash, expires_at, replaced_by_token_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, token_hash, expires_at, revoked_at, created_at, replaced_by_token_hash`,
      [existing.user_id, tokenHash, expiresAt, oldTokenHash]
    );

    return {
      token,
      tokenHash: result.rows[0].token_hash,
      userId: result.rows[0].user_id,
      expiresAt: result.rows[0].expires_at,
    };
  }

  /**
   * Clean up expired/revoked tokens (callable from a cron job).
   */
  static async cleanupExpired(): Promise<void> {
    await pgPool.query(
      `DELETE FROM lp_refresh_tokens
       WHERE revoked_at IS NOT NULL
         AND revoked_at < NOW() - INTERVAL '30 days'`
    );
    await pgPool.query(
      `DELETE FROM lp_refresh_tokens
       WHERE expires_at < NOW() - INTERVAL '7 days'`
    );
  }
}