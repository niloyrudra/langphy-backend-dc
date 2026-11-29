/**
 * Shared Jest setup for notification service — runs BEFORE every test file.
 * Provides test-safe defaults for env vars that src/ modules read AT IMPORT TIME.
 */
import crypto from "crypto";

process.env.NODE_ENV = "test";

// Generate a valid RSA key pair for testing (2048-bit)
if (!process.env.JWT_PRIVATE_KEY) {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    process.env.JWT_PRIVATE_KEY = privateKey;
    process.env.JWT_PUBLIC_KEY = publicKey;
} else {
    process.env.JWT_PUBLIC_KEY ||= "a".repeat(64);
}

process.env.KAFKA_BROKER ||= "localhost:9092";
process.env.PG_HOST ||= "localhost";
process.env.PG_USER ||= "test";
process.env.PG_PASSWORD ||= "test";
process.env.PG_DB ||= "test";