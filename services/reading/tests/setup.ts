/**
 * Shared test setup for services/reading.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.READING_MONGO_URI = process.env.READING_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.READING_COLLECTION = process.env.READING_COLLECTION || "readings";
process.env.READING_CONTENT_VERSION = process.env.READING_CONTENT_VERSION || "1";
