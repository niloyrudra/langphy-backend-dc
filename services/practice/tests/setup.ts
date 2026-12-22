/**
 * Shared test setup for services/practice.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.PRACTICE_MONGO_URI = process.env.PRACTICE_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.PRACTICE_COLLECTION = process.env.PRACTICE_COLLECTION || "practices";
process.env.PRACTICE_CONTENT_VERSION = process.env.PRACTICE_CONTENT_VERSION || "1";
