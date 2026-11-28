/**
 * Centralised startup env validation. Called once at boot from index.ts.
 *
 * Gateway service requires JWT_PUBLIC_KEY (to verify tokens), KAFKA_BROKER (event production),
 * and Postgres connectivity (event inbox). Refuses to start with undefined config
 * instead of failing at runtime.
 */

export interface ValidatedEnv {
    jwtPublicKey: string;
    kafkaBroker: string;
    serviceName: string;
    port: number;
    postgresConfigured: boolean;
    corsOrigin: string | undefined;
}

export class EnvValidationError extends Error {
    constructor(public readonly issues: string[]) {
        super(`Environment validation failed:\n - ${issues.join("\n - ")}`);
        Object.setPrototypeOf(this, EnvValidationError.prototype);
    }
}

export function validateEnv(env: NodeJS.ProcessEnv = process.env): ValidatedEnv {
    const issues: string[] = [];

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

    if (issues.length > 0) {
        throw new EnvValidationError(issues);
    }

    return {
        jwtPublicKey: jwtPublicKey!,
        kafkaBroker: kafkaBroker!,
        serviceName: env.SERVICE_NAME || "gateway-service",
        port: parseInt(env.PORT || "3009", 10),
        postgresConfigured,
        corsOrigin: env.CORS_ORIGIN?.trim() || undefined,
    };
}