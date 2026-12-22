/**
 * Shared test setup for services/listening.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.LISTENING_MONGO_URI = process.env.LISTENING_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.LISTENING_COLLECTION = process.env.LISTENING_COLLECTION || "listenings";
process.env.LISTENING_CONTENT_VERSION = process.env.LISTENING_CONTENT_VERSION || "1";
