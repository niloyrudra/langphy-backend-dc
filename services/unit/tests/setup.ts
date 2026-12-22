/**
 * Shared test setup for services/unit.
 * Runs before each test file. Sets test-safe env defaults so importing
 * src modules never throws.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.UNIT_MONGO_URI = process.env.UNIT_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.UNIT_COLLECTION = process.env.UNIT_COLLECTION || "units";
process.env.UNIT_CONTENT_VERSION = process.env.UNIT_CONTENT_VERSION || "1";
