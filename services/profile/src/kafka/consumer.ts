import type { Consumer } from "kafkajs";
import { kafka } from "./kafka.client.js";
import { pgPool } from "../db/index.js";
import { connectWithRetry, TOPICS, UserDeletedEventSchema, UserRegisteredEventSchema } from "@langphy/shared";
import { sendRaw } from "./producer.js";

const serviceName = process.env.SERVICE_NAME || "profile-service";
const consumerGroupId = `${serviceName}-group`;

export const consumer: Consumer = kafka.consumer({
    groupId: consumerGroupId,
});

const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 1000;

/**
 * Publish a poison message to the profile consumer DLQ so it can be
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
            payload_length: message.value?.toString().length ?? 0,
            failed_at: new Date().toISOString(),
        };
        await sendRaw(TOPICS.PROFILE_CONSUMER_DLQ, message.key?.toString() || "", dlqEvent);
        console.error(
            `[profile-consumer] DLQ ${reason} for ${topic}[${partition}@${message.offset}]`,
        );
    } catch (dlqErr) {
        console.error(`[profile-consumer] DLQ send failed:`, dlqErr);
    }
}

let started = false;
let startupPromise: Promise<void> | null = null;

/**
 * Starts the profile event consumers.
 *
 * Each event is processed inside a single Postgres transaction:
 *   - idempotency check (event_inbox)
 *   - business write (profile create/delete, deleted_users record)
 *   - event_inbox insert
 * If any step fails the whole transaction rolls back and the error is
 * rethrown, so Kafka does NOT commit the offset and the event is retried.
 *
 * Handler failures are retried up to MAX_RETRIES times with exponential
 * backoff. Persistent failures go to the DLQ and the offset is committed
 * so the partition is not blocked forever.
 *
 * Concurrent callers are deduplicated: only one startup proceeds; others
 * await the same promise. Prevents duplicate consumer loops on the same
 * groupId.
 */
export const startProfileConsumers = async (): Promise<void> => {
    if (started) return undefined;
    if (startupPromise) return startupPromise;

    return (startupPromise = (async () => {
        try {
            await connectWithRetry(consumer, serviceName);

            await consumer.subscribe({ topic: TOPICS.USER_REGISTERED });
            await consumer.subscribe({ topic: TOPICS.USER_DELETED });

            console.log(`[${serviceName}] Kafka consumer subscribed`);

            started = true;

            await consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
            if (!message?.value) return;

            const offset = message.offset;
            const rawValue = message.value.toString();

            if (!rawValue) {
                console.warn(`[profile-consumer] empty message on ${topic}; skipping`);
                await commit(topic, partition, offset);
                return;
            }

            let raw: unknown;
            try {
                raw = JSON.parse(rawValue);
            } catch (parseErr) {
                // Malformed JSON — re-delivery would never fix this.
                await sendToDLQ(topic, partition, message, "malformed_json", parseErr as Error);
                await commit(topic, partition, offset);
                return;
            }

            if (topic === TOPICS.USER_DELETED) {
                const parsed = UserDeletedEventSchema.safeParse(raw);
                if (!parsed.success) {
                    await sendToDLQ(topic, partition, message, "schema_parse_failed", parsed.error as Error);
                    await commit(topic, partition, offset);
                    return;
                }
                const event = parsed.data;

                // Handler with bounded retries.
                let attempt = 0;
                while (true) {
                    try {
                        const client = await pgPool.connect();
                        try {
                            await client.query("BEGIN");

                            const existing = await client.query(
                                `SELECT event_id FROM event_inbox WHERE event_id = $1`,
                                [event.event_id]
                            );
                            if (existing.rows[0]) {
                                await client.query("COMMIT");
                                return;
                            }

                            await client.query(
                                `INSERT INTO deleted_users (user_id, deleted_at)
                                 VALUES ($1, NOW())
                                 ON CONFLICT (user_id) DO NOTHING`,
                                [event.user_id]
                            );

                            await client.query(
                                `DELETE FROM lp_profiles WHERE user_id = $1`,
                                [event.user_id]
                            );

                            await client.query(
                                `INSERT INTO event_inbox (
                                    event_id, event_type, event_version, user_id, occurred_at, payload
                                ) VALUES ($1, $2, $3, $4, $5, $6)`,
                                [
                                    event.event_id,
                                    event.event_type,
                                    event.event_version,
                                    event.user_id,
                                    event.occurred_at.toISOString(),
                                    JSON.stringify(event.payload),
                                ]
                            );

                            await client.query("COMMIT");
                            console.log("🗑 Profile deleted for:", event.user_id);
                        } catch (err) {
                            await client.query("ROLLBACK").catch(() => {});
                            throw err;
                        } finally {
                            client.release();
                        }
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
                            `[profile-consumer] handler failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms:`,
                            err,
                        );
                        await new Promise((r) => setTimeout(r, delay));
                    }
                }
            }

            if (topic === TOPICS.USER_REGISTERED) {
                const parsed = UserRegisteredEventSchema.safeParse(raw);
                if (!parsed.success) {
                    await sendToDLQ(topic, partition, message, "schema_parse_failed", parsed.error as Error);
                    await commit(topic, partition, offset);
                    return;
                }
                const event = parsed.data;

                // Handler with bounded retries.
                let attempt = 0;
                while (true) {
                    try {
                        const client = await pgPool.connect();
                        try {
                            await client.query("BEGIN");

                            const existing = await client.query(
                                `SELECT event_id FROM event_inbox WHERE event_id = $1`,
                                [event.event_id]
                            );
                            if (existing.rows[0]) {
                                await client.query("COMMIT");
                                return;
                            }

                            await client.query(
                                `INSERT INTO lp_profiles (user_id, username)
                                 VALUES ($1, $2)
                                 ON CONFLICT (user_id) DO NOTHING`,
                                [event.user_id, event.payload.email]
                            );

                            await client.query(
                                `INSERT INTO event_inbox (
                                    event_id, event_type, event_version, user_id, occurred_at, payload
                                ) VALUES ($1, $2, $3, $4, $5, $6)`,
                                [
                                    event.event_id,
                                    event.event_type,
                                    event.event_version,
                                    event.user_id,
                                    event.occurred_at.toISOString(),
                                    JSON.stringify(event.payload),
                                ]
                            );

                            await client.query("COMMIT");
                            console.log("✅ Profile created for user:", event.user_id);
                        } catch (err) {
                            await client.query("ROLLBACK").catch(() => {});
                            throw err;
                        } finally {
                            client.release();
                        }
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
                            `[profile-consumer] handler failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms:`,
                            err,
                        );
                        await new Promise((r) => setTimeout(r, delay));
                    }
                }
            }
        },
    });
        } finally {
            startupPromise = null;
        }
    })());
};

/**
 * Stops the Kafka consumer gracefully. Safe to call multiple times;
 * no-op if the consumer never started.
 */
export const stopProfileConsumers = async (): Promise<void> => {
    if (!started) return;
    started = false;
    startupPromise = null;
    try {
        await consumer.stop();
        await consumer.disconnect();
        console.log("Kafka Profile Consumer disconnected");
    } catch (err) {
        console.error("Kafka Profile Consumer disconnect failed:", err);
    }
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
};
