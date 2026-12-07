import express, { type Express } from "express";
import helmet from "helmet";
import cors from "cors";
import bodyParser from "body-parser";
import type { Server } from "http";
import { loggingMiddleware, setupLogging } from "@langphy/shared/logging";

import { eventRouter } from "./routes/event.route.js";
import { dbRouter } from "./routes/db-route.js";
import { errorHandler } from "./middlewares/error-handler.js";

import { initProducer, shutdownProducer } from "./kafka/producer.js";
import { pgPool } from "./db/index.js";
import { validateEnv } from "./config/env.js";

// Setup structured logging
setupLogging({ serviceName: "gateway-service", level: process.env.LOG_LEVEL || "info" });

// ─────────────────────────────────────────────────────────────────────────
// 1. Validate env BEFORE we open any sockets. Bad config should fail fast.
// ─────────────────────────────────────────────────────────────────────────
let cfg: ReturnType<typeof validateEnv>;
try {
    cfg = validateEnv();
} catch (err) {
    console.error("[startup] env validation failed:", err);
    process.exit(1);
}

const { port } = cfg;

const app: Express = express();

// ─────────────────────────────────────────────────────────────────────────
// 2. Middleware
// ─────────────────────────────────────────────────────────────────────────
// Structured logging middleware (must be first to capture all requests)
app.use(loggingMiddleware);

app.use(helmet());
app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

const allowedOrigins: string[] = cfg.corsOrigin
    ? [cfg.corsOrigin].filter((origin) => {
          if (!origin || typeof origin !== "string") return false;
          try {
              new URL(origin);
              return true;
          } catch {
              return false;
          }
      })
    : [];

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.includes(origin)) {
                callback(null, true);
            } else {
                callback(new Error("Not allowed by CORS"));
            }
        },
    })
);

app.use(bodyParser.json({ limit: "1mb" }));

// ─────────────────────────────────────────────────────────────────────────
// 3. Routers
// ─────────────────────────────────────────────────────────────────────────
app.use(eventRouter);
app.use(dbRouter);

app.use(errorHandler);

// ─────────────────────────────────────────────────────────────────────────
// 4. Graceful shutdown — registered BEFORE start() so a SIGTERM during
//    startup still tears down what was opened.
// ─────────────────────────────────────────────────────────────────────────
let httpServer: Server | undefined;
let shuttingDown = false;

const gracefulShutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] received ${signal}, draining…`);

    // 1. Close the HTTP listener so no new connections are accepted.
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

    // 2. Disconnect the Kafka producer (flush in-flight).
    await shutdownProducer().catch((err) =>
        console.error("[shutdown] kafka disconnect failed:", err)
    );

    // 3. Drain the Postgres pool last so all DB writes complete.
    await pgPool.end().catch((err) =>
        console.error("[shutdown] pgPool end failed:", err)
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
    console.error("[FATAL] unhandledRejection:", reason);
    // Don't exit on unhandled rejection — let the request finish and log it.
    // (Exiting here loses in-flight work; Express 5 natively handles
    // async handler rejections by forwarding them to errorHandler.)
});

// ─────────────────────────────────────────────────────────────────────────
// 5. Boot
// ─────────────────────────────────────────────────────────────────────────
const start = async () => {
    try {
        await initProducer();
        console.log("Kafka Gateway Producer connected successfully!");
    } catch (err) {
        console.error("Kafka Producer failed to connect, shutting down service:", err);
        process.exit(1);
    }

    httpServer = app.listen(port, "::", () => {
        console.log(`Gateway Service listening on port ${port}`);
        console.log("KAFKA_BROKER:", process.env.KAFKA_BROKER);
    });
};

start();