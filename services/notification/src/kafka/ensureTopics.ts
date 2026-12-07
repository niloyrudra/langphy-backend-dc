import { kafka } from "./kafka.client.js";
import { TOPICS } from "@langphy/shared";

export const ensureTopics = async () => {
    const admin = kafka.admin();
    await admin.connect();

    const existing = await admin.listTopics();

    const required = [
        TOPICS.USER_REGISTERED,
        TOPICS.USER_DELETED,
        TOPICS.SESSION_COMPLETED,
        TOPICS.VOCAB_SESSION_COMPLETED,
        TOPICS.VOCAB_WORD_MASTERED,
        TOPICS.VOCAB_ACHIEVEMENT_UNLOCKED,
        TOPICS.STREAK_UPDATED,
        TOPICS.REMINDER_TRIGGERED,
        TOPICS.NOTIFICATION_CREATED,
        TOPICS.USERS_EVENTS_DLQ,
        TOPICS.STREAKS_CONSUMER_DLQ,
        TOPICS.PROGRESS_CONSUMER_DLQ,
        TOPICS.PERFORMANCE_CONSUMER_DLQ,
        TOPICS.SETTINGS_CONSUMER_DLQ,
        TOPICS.VOCAB_ARENA_CONSUMER_DLQ,
        TOPICS.PROFILE_CONSUMER_DLQ,
    ];

    const missing = required.filter(t => !existing.includes(t));

    if (missing.length > 0) {
        await admin.createTopics({
            topics: missing.map(topic => ({
                topic,
                numPartitions: 1,
                replicationFactor: 1,
            })),
        });
        console.log(`[Kafka] Created topics: ${missing.join(", ")}`);
    } else {
        console.log("[Kafka] All topics already exist.");
    }

    await admin.disconnect();
};