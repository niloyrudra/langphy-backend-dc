/**
 * RS256 JWT utilities for the Langphy platform.
 *
 * Migration from HS256 (shared symmetric secret) to RS256 (asymmetric
 * key pair) eliminates the cross-service key-compromise blast radius:
 *
 *   - Auth service holds JWT_PRIVATE_KEY (signs tokens).
 *   - All other services hold only JWT_PUBLIC_KEY (verifies tokens).
 *   - Leaking any verifier's public key is harmless — it cannot forge tokens.
 *
 * Env vars:
 *   JWT_PRIVATE_KEY — PEM-encoded RSA private key (auth service only).
 *   JWT_PUBLIC_KEY  — PEM-encoded RSA public key (all verifier services).
 *   JWT_ISSUER      — Expected "iss" claim (e.g., "langphy-auth-prod").
 *   JWT_AUDIENCE    — Expected "aud" claim (e.g., "langphy-mobile-prod").
 *
 * Both keys can be generated once:
 *   openssl genrsa -out jwt_private.pem 2048
 *   openssl rsa -in jwt_private.pem -pubout -out jwt_public.pem
 */

import jwt from "jsonwebtoken";
import type { SignOptions, VerifyOptions } from "jsonwebtoken";
import { z } from "zod";

const JWT_PRIVATE_KEY = process.env.JWT_PRIVATE_KEY;
const JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY;
const JWT_ISSUER = process.env.JWT_ISSUER;
const JWT_AUDIENCE = process.env.JWT_AUDIENCE;

if (!JWT_PRIVATE_KEY && !JWT_PUBLIC_KEY) {
    throw new Error(
        "JWT_PUBLIC_KEY (and JWT_PRIVATE_KEY for the signer) must be set. " +
            "Generate with:\n" +
            "  openssl genrsa -out jwt_private.pem 2048\n" +
            "  openssl rsa -in jwt_private.pem -pubout -out jwt_public.pem",
    );
}

const DEFAULT_SIGN_OPTIONS: SignOptions = {
    algorithm: "RS256",
    expiresIn: "1h",
    ...(JWT_ISSUER ? { issuer: JWT_ISSUER } : {}),
    ...(JWT_AUDIENCE ? { audience: JWT_AUDIENCE } : {}),
};

const DEFAULT_VERIFY_OPTIONS: VerifyOptions = {
    algorithms: ["RS256"],
    ...(JWT_ISSUER ? { issuer: JWT_ISSUER } : {}),
    ...(JWT_AUDIENCE ? { audience: JWT_AUDIENCE } : {}),
};

/**
 * Sign a JWT with the RS256 private key. Only the auth service should
 * call this (it is the sole token issuer).
 */
export function signJwt(
    payload: object,
    options?: SignOptions,
): string {
    if (!JWT_PRIVATE_KEY) {
        throw new Error(
            "JWT_PRIVATE_KEY is not set — only the auth service can sign tokens.",
        );
    }
    return jwt.sign(payload, JWT_PRIVATE_KEY, {
        ...DEFAULT_SIGN_OPTIONS,
        ...options,
    });
}

/**
 * Verify a JWT with the RS256 public key. All consumer services call this.
 * Returns the decoded payload or throws on invalid/expired tokens.
 */
export function verifyJwt<T = Record<string, unknown>>(
    token: string,
    options?: VerifyOptions,
): T {
    if (!JWT_PUBLIC_KEY) {
        throw new Error("JWT_PUBLIC_KEY is not set — cannot verify tokens.");
    }
    return jwt.verify(token, JWT_PUBLIC_KEY, {
        ...DEFAULT_VERIFY_OPTIONS,
        ...options,
    }) as T;
}

/**
 * Decode a JWT without verification (payload inspection only).
 * Safe to call without any key configured.
 */
export function decodeJwt<T = Record<string, unknown>>(token: string): T | null {
    return jwt.decode(token) as T | null;
}

export { JWT_PUBLIC_KEY, JWT_PRIVATE_KEY };

export type { SignOptions, VerifyOptions };

// Zod schema for validating key presence at boot (optional, used by env validators)
export const JwtKeysSchema = z.object({
    jwtPrivateKey: z.string().min(1).optional(),
    jwtPublicKey: z.string().min(1),
});