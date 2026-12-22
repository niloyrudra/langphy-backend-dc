/**
 * Shared test setup for services/writing.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.WRITING_MONGO_URI = process.env.WRITING_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.WRITING_COLLECTION = process.env.WRITING_COLLECTION || "writings";
process.env.WRITING_CONTENT_VERSION = process.env.WRITING_CONTENT_VERSION || "1";
