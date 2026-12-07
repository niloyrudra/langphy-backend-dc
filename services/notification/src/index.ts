import Express from "express";
import helmet from "helmet";
import type { Server } from "http";
import { loggingMiddleware, setupLogging } from "@langphy/shared/logging";
import { NotificationRouter } from "./routes/notification.route.js";
import { errorHandler } from "./middlewares/error-handler.js";
import pkg from "body-parser";
import { dbRouter } from "./routes/db-route.js";
import { initProducer, shutdownProducer } from "./kafka/producer.js";
import { initConsumer, stopConsumer } from "./kafka/consumer.js";
import { startDailyReminderJob, stopDailyReminderJob } from "./jobs/daily-reminder.job.js";
import { ensureTopics } from "./kafka/ensureTopics.js";
const {json} = pkg;

// Setup structured logging
setupLogging({ serviceName: "notification-service", level: process.env.LOG_LEVEL || "info" });

const app = Express();

app.use(helmet());
app.set("trust proxy", 1);
app.use( json() );

// Structured logging middleware (must be first to capture all requests)
app.use(loggingMiddleware);

app.use( dbRouter );
app.use( NotificationRouter );

app.use( errorHandler );

// ─────────────────────────────────────────────────────────────────────────
// Graceful shutdown — registered BEFORE start() so a SIGTERM during
// startup still tears down what was opened.
// ─────────────────────────────────────────────────────────────────────────
let httpServer: Server | undefined;
let shuttingDown = false;

const gracefulShutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] received ${signal}, draining…`);

    // 1. Stop the cron job first
    stopDailyReminderJob();

    // 2. Stop the Kafka consumer
    await stopConsumer().catch((err) =>
        console.error("[shutdown] kafka consumer stop failed:", err)
    );

    // 3. Close the HTTP listener so no new connections are accepted.
    await new Promise<void>((resolve) => {
        if (!httpServer) return resolve();
        httpServer.close((err) => {
            if (err) console.error("[shutdown] http close error:", err);
            resolve();
        });
        // Force-exit if close hangs (in-flight requests stuck).
        setTimeout(() => {
            console.warn("[shutdown] forcing exit after 10s timeout");
            process.exit(1);
        }, 10_000).unref();
    });

    // 4. Disconnect the Kafka producer (flush in-flight).
    await shutdownProducer().catch((err) =>
        console.error("[shutdown] kafka disconnect failed:", err)
    );

    console.log("[shutdown] done");
    process.exit(0);
};

process.on("SIGTERM", () => {
    void gracefulShutdown("SIGTERM");
});
process.on("SIGINT", () => {
    void gracefulShutdown("SIGINT");
});

process.on("uncaughtException", (err) => {
    console.error("[FATAL] uncaughtException:", err);
    void gracefulShutdown("uncaughtException");
});
process.on("unhandledRejection", (reason) => {
    // Don't exit on unhandled rejection — let the request finish and log it.
    // (Exiting here loses in-flight work; Express 5 natively handles
    // async handler rejections by forwarding them to errorHandler.)
    console.error("[FATAL] unhandledRejection:", reason);
});

const start = async () => {
    // Kafka is not optional for this service — it consumes user events and
    // produces notifications. If Kafka is unavailable at boot, exit so the
    // container restarts and the healthcheck fails instead of silently
    // booting as a zombie (HTTP up, Kafka dead).
    try {
        await ensureTopics();
        await initConsumer();
    } catch (err) {
        console.error("[FATAL] Kafka consumer failed to start:", err);
        process.exit(1);
    }
    try {
        await initProducer();
    } catch (err) {
        console.error("[FATAL] Kafka producer failed to start:", err);
        process.exit(1);
    }

    // 👇 START CRON HERE
    startDailyReminderJob();

    const PORT: number = parseInt(process.env.PORT || "4011", 10);
    httpServer = app.listen( PORT, '::', () => console.log(`Notifications Service is running on port ${PORT}`) );
}
start();