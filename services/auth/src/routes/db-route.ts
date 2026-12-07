import { Router } from "express";
import { pgPool } from "../db/index.js";
import { redis } from "../config/redis.js";
import { kafka } from "../kafka/kafka.client.js";

const router = Router();

router.get("/api/users/db", async (req, res) => {
    const checks: Record<string, { status: string; error?: string }> = {};

    // Check PostgreSQL
    try {
        await pgPool.query("SELECT 1");
        checks.postgres = { status: "healthy" };
    } catch (err) {
        checks.postgres = { status: "unhealthy", error: String(err) };
    }

    // Check Redis
    try {
        await redis.ping();
        checks.redis = { status: "healthy" };
    } catch (err) {
        checks.redis = { status: "unhealthy", error: String(err) };
    }

    // Check Kafka (just verify broker connectivity)
    try {
        const admin = kafka.admin();
        await admin.connect();
        await admin.listTopics();
        await admin.disconnect();
        checks.kafka = { status: "healthy" };
    } catch (err) {
        checks.kafka = { status: "unhealthy", error: String(err) };
    }

    const allHealthy = Object.values(checks).every((c) => c.status === "healthy");
    const statusCode = allHealthy ? 200 : 503;

    res.status(statusCode).json({
        status: allHealthy ? "ready" : "not_ready",
        service: "auth-service",
        checks,
    });
});

export { router as dbRouter };