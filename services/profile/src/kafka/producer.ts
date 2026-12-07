import { TOPICS } from "@langphy/shared";
import { kafka } from "./kafka.client.js";

export let producer: ReturnType<typeof kafka.producer> | null = null;

export const initProducer = async () => {
    let retries = 10;
    producer = kafka.producer();

    while (retries > 0) {
        try {
            await producer.connect();
            console.log("Profile - Kafka Producer connected successfully!");
            return;
        } catch (err: any) {
            console.log("Profile - Kafka not ready, retrying...", err.message);
            retries--;
            await new Promise((res) => setTimeout(res, 3000));
        }
    }

    throw new Error("Profile - Kafka not ready after retries");
};

export const shutdownProducer = async () => {
    if (!producer) return;
    try {
        await producer.disconnect();
        console.log("Profile - Kafka Producer disconnected");
    } catch (err) {
        console.error("Profile - Kafka Producer disconnect failed:", err);
    } finally {
        producer = null;
    }
};

/** Internal low-level sender for DLQ and other raw publishes. */
export const sendRaw = async (
    topic: string,
    key: string,
    value: unknown,
): Promise<void> => {
    if (!producer) throw new Error("Profile - Kafka producer not initialized");

    await producer.send({
        topic,
        messages: [
            {
                key,
                value: JSON.stringify(value),
            },
        ],
    });
};
