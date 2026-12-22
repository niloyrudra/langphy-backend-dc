/**
 * Shared test setup for services/quiz.
 */
process.env.NODE_ENV = "test";
process.env.JWT_PUBLIC_KEY = process.env.JWT_PUBLIC_KEY || "a".repeat(64);
process.env.KAFKA_BROKER = process.env.KAFKA_BROKER || "localhost:9092";
process.env.QUIZ_MONGO_URI = process.env.QUIZ_MONGO_URI || "mongodb://test:test@localhost:27017/test";
process.env.QUIZ_COLLECTION = process.env.QUIZ_COLLECTION || "quizzes";
process.env.QUIZ_CONTENT_VERSION = process.env.QUIZ_CONTENT_VERSION || "1";
