/**
 * Shared test setup. Runs before each test file.
 *
 * Stops dotenv from leaking developer .env values into test runs.
 * Sets a known-good JWT_PUBLIC_KEY so validateEnv has a valid value.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY =
    process.env.JWT_PUBLIC_KEY ||
    "a".repeat(64); // 64 hex chars (a = valid hex), satisfies validateEnv()
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.POSTGRES_DATABASE_URL =
    process.env.POSTGRES_DATABASE_URL || "postgresql://test:test@localhost:5432/langphy_performance";