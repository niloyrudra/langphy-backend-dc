import { TOPICS, type BaseEvent, type ProgressUpdatedEvent } from "@langphy/shared";
import { kafka } from "./kafka.client.js";
import { DeletedUsersRepo } from "../repos/deleted-users.repo.js";

export let producer: ReturnType<typeof kafka.producer> | null = null;

export const initProducer = async () => {
    let retries = 10;
    producer = kafka.producer();

    while( retries > 0 ) {
        try {
            await producer.connect();
            console.log("Progress - Kafka Producer connected successfully!");
            return;
        }
        catch(err: any) {
            console.log("Progress - Kafka not ready, retrying...", err.message);
            retries--;
            await new Promise( res => setTimeout( res, 3000 ) );
        }
    }

    throw new Error("Progress - Kafka not ready after retries");
};

/**
 * Disconnect the producer (flush in-flight sends). Safe to call multiple
 * times; no-op when the producer was never initialised.
 */
export const shutdownProducer = async () => {
    if (!producer) return;
    try {
        await producer.disconnect();
        console.log("Progress - Kafka Producer disconnected");
    } catch (err) {
        console.error("Progress - Kafka Producer disconnect failed:", err);
    } finally {
        producer = null;
    }
};

/**
 * Internal low-level sender
 */
export const sendRaw = async (
    topic: string,
    key: string,
    value: unknown
): Promise<void> => {
    if( !producer ) throw new Error("Progress - Kafka producer not initialized");

    await producer.send({
        topic,
        messages: [
            {
                key,
                value: JSON.stringify( value )
            },
        ],
    });
};

/**
 * Generic event publisher
 * Used by:
 * - outbox publisher
 * - retry publisher
 * - direct publishers (optional)
 */
export const publishEvent = async ( event: BaseEvent ): Promise<void> => {
    await sendRaw(
        TOPICS.PROGRESS_UPDATED,
        event.user_id,
        event
    );
};

/**
 * Sends a progress updated event to Kafka
 * @param event
 * @return void
 * 
 */
export const send = async ( event: ProgressUpdatedEvent ) => {
    if( !producer ) throw new Error(  "Progress - Kafka producer not initialized");
    if( await DeletedUsersRepo.exists( event.user_id ) ) return;

    await producer.send({
        topic: TOPICS.PROGRESS_UPDATED,
        messages: [
            {
                key: event.user_id,
                value: JSON.stringify( event )
            },
        ],
    });
};

/* =====================
    EVENT PUBLISHERS
===================== */
export const publishProgressUpdated = async ( event: ProgressUpdatedEvent ) => send( event );