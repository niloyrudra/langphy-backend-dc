import { kafka } from "./kafka.client.js";
import { connectWithRetry, TOPICS } from "@langphy/shared";
import {
    SessionCompletedEventSchema,
    UserDeletedEventSchema,
    VocabSessionCompletedEventSchema,
    type SessionCompletedEvent,
    type UserDeletedEvent,
    type VocabSessionCompletedEvent,
} from "@langphy/shared";
import { topicHandlerMap, type HandlerContext } from "./handler-registry.js";
import { producer } from "./producer.js";

const serviceName = process.env.SERVICE_NAME || "streaks-service";
const consumerGroupId = `${serviceName}-group`;

export const consumer = kafka.consumer({
    groupId: consumerGroupId,
    sessionTimeout: 30_000,
    heartbeatInterval: 3_000,
    maxBytesPerPartition: 1_048_576,
    retry: { retries: 5 },
});

const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 1000;

/**
 * Publish a poison message to the streaks consumer DLQ so it can be
 * inspected later without blocking the partition forever. Payload is
 * intentionally redacted to avoid PII leakage in the DLQ topic.
 */
async function sendToDLQ(
    topic: string,
    partition: number,
    message: { offset: string; key?: Buffer | null; value?: Buffer | null },
    reason: string,
    error?: Error,
): Promise<void> {
    try {
        const dlqEvent = {
            original_topic: topic,
            original_partition: partition,
            original_offset: message.offset,
            reason,
            error: error?.message,
            has_payload: message.value !== null && message.value !== undefined,
            failed_at: new Date().toISOString(),
        };
        await producer.send({
            topic: TOPICS.STREAKS_CONSUMER_DLQ,
            messages: [
                {
                    key: message.key?.toString() || "",
                    value: JSON.stringify(dlqEvent),
                },
            ],
        });
        console.error(
            `[streaks-consumer] DLQ ${reason} for ${topic}[${partition}@${message.offset}]`,
        );
    } catch (dlqErr) {
        console.error(`[streaks-consumer] DLQ send failed:`, dlqErr);
    }
}

export const initConsumer = async () => {
    await connectWithRetry(consumer, serviceName);

    await consumer.subscribe({
        topic: TOPICS.SESSION_COMPLETED,
        fromBeginning: false,
    });
    await consumer.subscribe({
        topic: TOPICS.VOCAB_SESSION_COMPLETED,
        fromBeginning: false,
    });
    await consumer.subscribe({
        topic: TOPICS.USER_DELETED,
        fromBeginning: false,
    });

    await consumer.run({
        // We commit offsets MANUALLY after a handler returns successfully.
        autoCommit: false,
        eachMessage: async ({ topic, partition, message }) => {
            const offset = message.offset;
            const rawValue = message.value?.toString();

            if (!rawValue) {
                console.warn(
                    `[streaks-consumer] empty message on ${topic}; skipping`,
                );
                await commit(topic, partition, offset);
                return;
            }

            const ctx: HandlerContext = { topic, partition, offset };

            let raw: unknown;
            try {
                raw = JSON.parse(rawValue);
            } catch (parseErr) {
                // Malformed JSON — re-delivery would never fix this.
                await sendToDLQ(topic, partition, message, "malformed_json", parseErr as Error);
                await commit(topic, partition, offset);
                return;
            }

            const handler = topicHandlerMap[topic];
            if (!handler) {
                console.warn(
                    `[streaks-consumer] no handler for ${topic}; skipping`,
                );
                await commit(topic, partition, offset);
                return;
            }

            let event: unknown;
            try {
                if (topic === TOPICS.SESSION_COMPLETED) {
                    event = SessionCompletedEventSchema.parse(raw);
                } else if (topic === TOPICS.VOCAB_SESSION_COMPLETED) {
                    event = VocabSessionCompletedEventSchema.parse(raw);
                } else if (topic === TOPICS.USER_DELETED) {
                    event = UserDeletedEventSchema.parse(raw);
                } else {
                    console.warn(
                        `[streaks-consumer] unhandled topic ${topic}; skipping`,
                    );
                    await commit(topic, partition, offset);
                    return;
                }
            } catch (parseErr) {
                // Schema validation failed — a malformed event will never
                // become valid on redelivery. Send to DLQ and commit.
                await sendToDLQ(topic, partition, message, "schema_parse_failed", parseErr as Error);
                await commit(topic, partition, offset);
                return;
            }

            // Handler with bounded retries. Transient DB errors may succeed
            // on retry; persistent failures go to the DLQ.
            let attempt = 0;
            while (true) {
                try {
                    await handler.handle(event as any, ctx);
                    await commit(topic, partition, offset);
                    return;
                } catch (err) {
                    attempt++;
                    if (attempt >= MAX_RETRIES) {
                        await sendToDLQ(topic, partition, message, "handler_failed", err as Error);
                        await commit(topic, partition, offset);
                        return;
                    }
                    const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
                    console.warn(
                        `[streaks-consumer] handler failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms:`,
                        err,
                    );
                    await new Promise((r) => setTimeout(r, delay));
                }
            }
        },
    });
};

/**
 * Commit the offset for a single (topic, partition) using the
 * "next-offset" convention: Kafka expects the offset of the NEXT
 * message to consume, not the one we just processed.
 */
async function commit(
    topic: string,
    partition: number,
    offset: string,
): Promise<void> {
    const next = (BigInt(offset) + 1n).toString();
    await consumer.commitOffsets([
        { topic, partition, offset: next },
    ]);
}

// Keep type-only exports so handler files can still reference these
// symbols if they need to.
export type { SessionCompletedEvent, UserDeletedEvent, VocabSessionCompletedEvent };
