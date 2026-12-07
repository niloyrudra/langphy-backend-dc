import { connectWithRetry, ReminderTriggeredEventSchema, SessionCompletedEventSchema, StreakUpdatedEventSchema, TOPICS, UserDeletedEventSchema, UserRegisteredEventSchema, VocabSessionCompletedEventSchema, VocabWordMasteredEventSchema, VocabAchievementUnlockedEventSchema } from "@langphy/shared";
import { kafka } from "./kafka.client.js";
import { getProducer } from "./producer.js";
import { EventIndexModel } from "../models/eventIndex.model.js";
import { topicHandlerMap } from "../application/handle.registry.js";
import { DeletedUsersRepo } from "../repos/deleted-users.repo.js";

const serviceName = process.env.SERVICE_NAME! ? process.env.SERVICE_NAME : 'notification-service';
const consumerGroupId = serviceName + '-group';
const consumer = kafka.consumer({
    groupId: consumerGroupId,
    sessionTimeout: 30000,
    heartbeatInterval: 3000,
    maxBytesPerPartition: 1048576,
    retry: {
        retries: 5,
    },
});

const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 1000;

function parseEventByTopic(topic: string, raw: any) {
    if (topic === TOPICS.USER_DELETED) return UserDeletedEventSchema.parse(raw);
    if (topic === TOPICS.USER_REGISTERED) return UserRegisteredEventSchema.parse(raw);
    if (topic === TOPICS.SESSION_COMPLETED) return SessionCompletedEventSchema.parse(raw);
    if (topic === TOPICS.VOCAB_SESSION_COMPLETED) return VocabSessionCompletedEventSchema.parse(raw);
    if (topic === TOPICS.VOCAB_WORD_MASTERED) return VocabWordMasteredEventSchema.parse(raw);
    if (topic === TOPICS.VOCAB_ACHIEVEMENT_UNLOCKED) return VocabAchievementUnlockedEventSchema.parse(raw);
    if (topic === TOPICS.STREAK_UPDATED) return StreakUpdatedEventSchema.parse(raw);
    if (topic === TOPICS.REMINDER_TRIGGERED) return ReminderTriggeredEventSchema.parse(raw);
    return null;
}

async function sendToDLQ(topic: string, partition: number, message: any, reason: string, error?: Error) {
    try {
        const producer = getProducer();
        const dlqEvent = {
            original_topic: topic,
            original_partition: partition,
            original_offset: message.offset,
            reason,
            error: error?.message,
            // Payload intentionally redacted — event payloads may contain PII
            // (emails, progress data, etc.). DLQ topics are often less tightly
            // access-controlled than input topics.
            has_payload: message.value !== null && message.value !== undefined,
            payload_length: message.value?.toString().length ?? 0,
            failed_at: new Date().toISOString(),
        };
        await producer.send({
            topic: TOPICS.USERS_EVENTS_DLQ,
            messages: [{
                key: message.key?.toString() || "",
                value: JSON.stringify(dlqEvent),
            }],
        });
        console.error(`[DLQ] ${reason} for ${topic}[${partition}@${message.offset}]`);
    } catch (dlqErr) {
        console.error(`[DLQ] Failed to send to DLQ:`, dlqErr);
    }
}

async function commitOffset(topic: string, partition: number, offset: string) {
    await consumer.commitOffsets([{
        topic,
        partition,
        offset: (BigInt(offset) + 1n).toString(),
    }]);
}

export const initConsumer = async () => {
    await connectWithRetry(consumer, serviceName);

    const topics = [
        TOPICS.USER_REGISTERED,
        TOPICS.USER_DELETED,
        TOPICS.SESSION_COMPLETED,
        TOPICS.VOCAB_SESSION_COMPLETED,
        TOPICS.VOCAB_WORD_MASTERED,
        TOPICS.VOCAB_ACHIEVEMENT_UNLOCKED,
        TOPICS.STREAK_UPDATED,
        TOPICS.REMINDER_TRIGGERED,
    ];

    for (const topic of topics) {
        await consumer.subscribe({ topic, fromBeginning: false });
    }

    await consumer.run({
        autoCommit: false,
        eachMessage: async ({ topic, partition, message }) => {
            if (!message.value) {
                await commitOffset(topic, partition, message.offset);
                return;
            }

            let raw: any;
            try {
                raw = JSON.parse(message.value.toString());
            } catch {
                await sendToDLQ(topic, partition, message, "malformed_json");
                await commitOffset(topic, partition, message.offset);
                return;
            }

            if (!raw.event_id || !raw.event_type || !raw.user_id) {
                await sendToDLQ(topic, partition, message, "missing_envelope_fields");
                await commitOffset(topic, partition, message.offset);
                return;
            }

            // Idempotency checks BEFORE schema parse — prevents infinite DLQ loop on parse failures
            if (await EventIndexModel.exists(raw.event_id)) {
                await commitOffset(topic, partition, message.offset);
                return;
            }
            if (await DeletedUsersRepo.exists(raw.user_id)) {
                await commitOffset(topic, partition, message.offset);
                return;
            }

            // Parse schema AFTER idempotency checks
            let event: any;
            try {
                event = parseEventByTopic(topic, raw);
            } catch (parseErr) {
                await sendToDLQ(topic, partition, message, "schema_parse_failed", parseErr as Error);
                await commitOffset(topic, partition, message.offset);
                return;
            }

            if (!event) {
                await commitOffset(topic, partition, message.offset);
                return;
            }

            const handler = topicHandlerMap[topic];
            if (!handler) {
                await commitOffset(topic, partition, message.offset);
                return;
            }

            // Retry loop with exponential backoff
            let attempt = 0;
            while (attempt < MAX_RETRIES) {
                try {
                    await handler.handle(event);
                    await EventIndexModel.markProcessed(event);
                    await commitOffset(topic, partition, message.offset);
                    return;
                } catch (handlerErr) {
                    attempt++;
                    if (attempt >= MAX_RETRIES) {
                        await sendToDLQ(topic, partition, message, "handler_failed", handlerErr as Error);
                        await commitOffset(topic, partition, message.offset);
                        return;
                    }
                    const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
                    console.warn(`[Consumer] Handler failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms:`, handlerErr);
                    await new Promise(r => setTimeout(r, delay));
                }
            }
        },
    });
};

export const stopConsumer = async (): Promise<void> => {
    try {
        await consumer.stop();
        await consumer.disconnect();
        console.log("Notification Kafka Consumer disconnected");
    } catch (err) {
        console.error("Notification Kafka Consumer disconnect failed:", err);
    }
};