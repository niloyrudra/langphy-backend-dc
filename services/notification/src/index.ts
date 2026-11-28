process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught Exception:', err);
    process.exit(1); // Let Railway restart the container cleanly
});

process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled Rejection:', reason);
    process.exit(1); // Same here
});

import Express from "express";
import helmet from "helmet";
import { NotificationRouter } from "./routes/notification.route.js";
import { errorHandler } from "./middlewares/error-handler.js";
import pkg from "body-parser";
import { dbRouter } from "./routes/db-route.js";
import { initProducer } from "./kafka/producer.js";
import { initConsumer } from "./kafka/consumer.js";
import { startDailyReminderJob } from "./jobs/daily-reminder.job.js";
import { ensureTopics } from "./kafka/ensureTopics.js";
const {json} = pkg;

const app = Express();

app.use(helmet());
app.use( json() );

app.use( dbRouter );
app.use( NotificationRouter );

app.use( errorHandler );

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
    app.listen( PORT, '::', () => console.log(`Notifications Service is running on port ${PORT}`) );
}
start();