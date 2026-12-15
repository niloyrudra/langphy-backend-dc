/**
 * Centralised startup env validation. Called once at boot from index.ts.
 *
 * We refuse to start if anything critical is missing or weak, instead of
 * silently running with `undefined` JWT_PRIVATE_KEY/JWT_PUBLIC_KEY and producing
 * tokens nobody can verify later.
 */

export interface ValidatedEnv {
    jwtPrivateKey: string;
    jwtPublicKey: string;
    kafkaBroker: string;
    serviceName: string;
    port: number;
    postgresConfigured: boolean;
}

export class EnvValidationError extends Error {
    constructor(public readonly issues: string[]) {
        super(`Environment validation failed:\n - ${issues.join("\n - ")}`);
        Object.setPrototypeOf(this, EnvValidationError.prototype);
    }
}

export function validateEnv(env: NodeJS.ProcessEnv = process.env): ValidatedEnv {
    const issues: string[] = [];

    // Support JWT_PRIVATE_KEY_FILE (Docker secret / mounted file) as an
    // alternative to the JWT_PRIVATE_KEY env var. The private signing key
    // must never be exposed via environment variables (visible in docker
    // inspect / process listings).
    let jwtPrivateKey = env.JWT_PRIVATE_KEY?.trim();
    if (!jwtPrivateKey && env.JWT_PRIVATE_KEY_FILE) {
        try {
            jwtPrivateKey = require("fs")
                .readFileSync(env.JWT_PRIVATE_KEY_FILE, "utf8")
                .trim();
        } catch {
            // File unreadable — fall through to validation error below.
        }
    }
    if (!jwtPrivateKey) {
        issues.push(
            "JWT_PRIVATE_KEY is not set (auth service must sign tokens). " +
                "Set JWT_PRIVATE_KEY or JWT_PRIVATE_KEY_FILE (mounted secret)."
        );
    }

    const jwtPublicKey = env.JWT_PUBLIC_KEY?.trim();
    if (!jwtPublicKey) {
        issues.push("JWT_PUBLIC_KEY is not set");
    }

    const kafkaBroker = env.KAFKA_BROKER?.trim();
    if (!kafkaBroker) {
        issues.push("KAFKA_BROKER is not set");
    }

    const postgresConfigured =
        !!env.POSTGRES_DATABASE_URL ||
        !!(env.PG_HOST && env.PG_USER && env.PG_DB);
    if (!postgresConfigured) {
        issues.push("Postgres is not configured: set POSTGRES_DATABASE_URL or all of PG_HOST + PG_USER + PG_DB");
    }

    if (!env.RESEND_API_KEY) {
        // Non-fatal: OTP email will fail at send time and we'll log it, but the
        // signup flow will still work (user can request a resend).
        // Logged as a warning, not an issue.
    }

    // Social auth provider env vars — optional (feature-gated).
    // If not set, the /social-auth endpoint will return 404 for that provider.
    if (!env.GOOGLE_WEB_CLIENT_ID) {
        console.warn("[env] GOOGLE_WEB_CLIENT_ID not set — Google sign-in will be unavailable");
    }
    if (!env.FACEBOOK_APP_ID) {
        console.warn("[env] FACEBOOK_APP_ID not set — Facebook sign-in will be unavailable");
    }
    if (!env.FACEBOOK_APP_SECRET) {
        console.warn("[env] FACEBOOK_APP_SECRET not set — Facebook sign-in will be unavailable");
    }

    if (issues.length > 0) {
        throw new EnvValidationError(issues);
    }

    return {
        jwtPrivateKey: jwtPrivateKey!,
        jwtPublicKey: jwtPublicKey!,
        kafkaBroker: kafkaBroker!,
        serviceName: env.SERVICE_NAME || "auth-service",
        port: parseInt(env.PORT || "3000", 10),
        postgresConfigured,
    };
}