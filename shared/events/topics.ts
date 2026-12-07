export const TOPICS = {
    USER_REGISTERED: "user.registered.v1",
    USER_PASSWORD_CHANGED: "user.password.changed.v1",
    USER_SIGNED_OUT: "user.signed-out.v1",
    USER_DELETED: "user.deleted.v1",

    USERS_EVENTS: "users.events.v1",
    USERS_EVENTS_RETRY: "users.events.retry.v1",
    USERS_EVENTS_DLQ: "users.events.dlq.v1",

    SETTINGS_UPDATED: "settings.updated.v1",

    STREAK_UPDATED: "streak.updated.v1",
    STREAK_UPDATED_DLQ: "streak.updated.dlq.v1",

    PRACTICE_COMPLETED: "practice.completed.v1",

    NOTIFICATION_CREATED: "notification.created.v1",
    REMINDER_TRIGGERED: "reminder.triggered.v1",
    
    // Progress service related
    PROGRESS_UPDATED: "progress.updated.v1",
    PROGRESS_UPDATED_DLQ: "progress.updated.dlq.v1",
    
    LESSON_COMPLETED: "lesson.completed.v1",
    SESSION_COMPLETED: "session.completed.v1",

    PERFORMANCE_UPDATED: "performance.updated.v1",
    PERFORMANCE_UPDATED_DLQ: "performance.updated.dlq.v1",

    // Vocabulary Arena (gamified vocab learning)
    VOCAB_SESSION_COMPLETED: "vocabulary.session.completed.v1",
    VOCAB_WORD_MASTERED: "vocabulary.word.mastered.v1",
    VOCAB_ACHIEVEMENT_UNLOCKED: "vocabulary.achievement.unlocked.v1",

    // Streaks consumer DLQ for poison messages (schema-parse failures,
    // handler failures after retries). Kept separate from STREAK_UPDATED_DLQ
    // which is for output streak.updated.v1 events.
    STREAKS_CONSUMER_DLQ: "streaks.consumer.dlq.v1",

    // Progress consumer DLQ for poison messages.
    PROGRESS_CONSUMER_DLQ: "progress.consumer.dlq.v1",

    // Performance consumer DLQ for poison messages.
    PERFORMANCE_CONSUMER_DLQ: "performance.consumer.dlq.v1",

    // Settings consumer DLQ for poison messages.
    SETTINGS_CONSUMER_DLQ: "settings.consumer.dlq.v1",

    // Vocab-arena consumer DLQ for poison messages.
    VOCAB_ARENA_CONSUMER_DLQ: "vocab-arena.consumer.dlq.v1",

    // Profile consumer DLQ for poison messages.
    PROFILE_CONSUMER_DLQ: "profile.consumer.dlq.v1",

    // ACHIEVEMENT_UNLOCKED: "achievement.unlocked.v1",
    // ACHIEVEMENTS_UPDATED: "achievements.updated.v1",
    // ACHIEVEMENTS_UPDATED_DLQ: "achievements.updated.dlq.v1",
} as const;