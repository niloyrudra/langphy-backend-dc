/**
 * Shared test setup for services/speaking.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.SPEAKING_MONGO_URI = process.env.SPEAKING_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.SPEAKING_COLLECTION = process.env.SPEAKING_COLLECTION || "speakings";
process.env.SPEAKING_CONTENT_VERSION = process.env.SPEAKING_CONTENT_VERSION || "1";
