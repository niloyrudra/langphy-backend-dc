/**
 * Structured JSON Logging for Node.js services.
 * Provides consistent structured logging with correlation IDs for request tracing.
 */

import { createLogger, format, transports, Logger, Logform } from "winston";
import { randomUUID } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { AsyncLocalStorage } from "async_hooks";

// Context storage for correlation ID and request context
const contextStorage = new AsyncLocalStorage<{
    correlationId: string;
    requestContext: Record<string, unknown>;
}>();

/**
 * Get the current correlation ID from context.
 */
export function getCorrelationId(): string | undefined {
    const store = contextStorage.getStore();
    return store?.correlationId;
}

/**
 * Get the current request context from context.
 */
export function getRequestContext(): Record<string, unknown> | undefined {
    const store = contextStorage.getStore();
    return store?.requestContext;
}

/**
 * Set request context (user_id, endpoint, etc.).
 */
export function setRequestContext(context: Record<string, unknown>): void {
    const store = contextStorage.getStore();
    if (store) {
        store.requestContext = { ...store.requestContext, ...context };
    }
}

/**
 * Clear request context.
 */
export function clearRequestContext(): void {
    const store = contextStorage.getStore();
    if (store) {
        store.requestContext = {};
    }
}

/**
 * Custom format that includes correlation ID and request context.
 */
const structuredFormat = format.combine(
    format.timestamp({ format: "YYYY-MM-DDTHH:mm:ss.SSSZ" }),
    format.errors({ stack: true }),
    format((info) => {
        const correlationId = getCorrelationId();
        if (correlationId) {
            info.correlation_id = correlationId;
        }

        const requestContext = getRequestContext();
        if (requestContext && Object.keys(requestContext).length > 0) {
            Object.assign(info, requestContext);
        }

        return info;
    })(),
    format.json()
);

/**
 * Text format for development.
 */
const textFormat = format.combine(
    format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
    format.errors({ stack: true }),
    format((info) => {
        const correlationId = getCorrelationId();
        if (correlationId) {
            info.correlationId = correlationId;
        }
        return info;
    })(),
    format.printf(({ timestamp, level, message, correlationId, service, ...meta }) => {
        const corrPart = correlationId ? ` [correlation_id=${correlationId}]` : "";
        const servicePart = service ? ` [service=${service}]` : "";
        const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : "";
        return `${timestamp} ${level.toUpperCase().padEnd(7)} ${servicePart}${corrPart} ${message}${metaStr}`;
    })
);

/**
 * Setup structured logging for a service.
 */
export interface LoggingOptions {
    serviceName: string;
    level?: string;
    formatType?: "json" | "text";
}

export function setupLogging(opts: LoggingOptions): Logger {
    const { serviceName, level = "info", formatType = "json" } = opts;

    const logger = createLogger({
        level,
        defaultMeta: { service: serviceName },
        format: formatType === "json" ? structuredFormat : textFormat,
        transports: [
            new transports.Console({
                handleExceptions: true,
                handleRejections: true,
            }),
        ],
    });

    // Reduce noise from common libraries
    if (level !== "debug") {
        logger.silent = false;
    }

    return logger;
}

/**
 * Express middleware to add correlation ID and request context.
 * Extracts X-Correlation-ID header or generates a new one.
 */
export function loggingMiddleware(req: Request, res: Response, next: NextFunction): void {
    const correlationId = (req.headers["x-correlation-id"] as string) || randomUUID().slice(0, 8);
    
    const requestContext = {
        method: req.method,
        path: req.path,
        clientIp: req.ip || req.socket.remoteAddress,
    };

    // Run the request handler within the context
    contextStorage.run(
        { correlationId, requestContext },
        () => {
            // Add correlation ID to response headers
            res.setHeader("X-Correlation-ID", correlationId);

            const startTime = process.hrtime.bigint();
            const logger = createLogger({
                level: "info",
                format: structuredFormat,
                transports: [new transports.Console()],
            });

            // Log request start (optional, can be verbose)
            // logger.debug("Request started", { correlationId, ...requestContext });

            // Capture response finish
            res.on("finish", () => {
                const durationNs = process.hrtime.bigint() - startTime;
                const durationMs = Number(durationNs) / 1_000_000;

                logger.info("Request completed", {
                    duration_ms: Math.round(durationMs * 100) / 100,
                    statusCode: res.statusCode,
                });
            });

            next();
        }
    );
}

/**
 * Helper to create a child logger with additional context.
 */
export function createChildLogger(logger: Logger, context: Record<string, unknown>): Logger {
    return logger.child(context);
}