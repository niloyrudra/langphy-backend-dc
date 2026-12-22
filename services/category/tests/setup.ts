/**
 * Shared test setup for services/category.
 * Runs before each test file. Sets test-safe env defaults so importing
 * src modules never throws.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.CATEGORY_MONGO_URI = process.env.CATEGORY_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.CATEGORY_COLLECTION = process.env.CATEGORY_COLLECTION || "categories";
process.env.CATEGORY_CONTENT_VERSION = process.env.CATEGORY_CONTENT_VERSION || "1";
