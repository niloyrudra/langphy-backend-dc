/**
 * Content-service kit — shared by the MongoDB content services
 * (`category`, `unit`, `practice`, `quiz`, `speaking`, `reading`, `writing`,
 * `listening`).
 *
 * A content service is intentionally small:
 *
 *   src/models/<resource>.model.ts    →  createContentModel(...) with service schema fields
 *   src/config.ts                     →  loadContentConfig(...)
 *   src/controllers/<name>.controller.ts → createContentControllers(...)
 *   src/routes/<name>.route.ts        →  createContentRouter(...)
 *   src/db/index.ts                   →  re-export connectMongo(...)
 *   src/index.ts                      →  bootstrapContentService(...)
 *
 * This module is standalone by design: it has NO kafka coupling so the
 * content services (pure GET HTTP servers) never pull in Kafka runtime code.
 * Zod is used only for request validation (lightweight, no heavy deps).
 */
import express, {
    type Application,
    type NextFunction,
    type Request,
    type RequestHandler,
    type Response,
    type Router,
} from "express";
import helmet from "helmet";
import cors from "cors";
import mongoose, { Schema, model, type InferSchemaType, type Model, type SchemaDefinition, type ConnectOptions } from "mongoose";
import { z } from "zod";
import { loggingMiddleware, setupLogging } from "./logging.js";
import { Redis } from "ioredis";

// ─────────────────────────────────────────────────────────────────────────────
// Content response cache (Redis-backed, graceful degradation)
// ─────────────────────────────────────────────────────────────────────────────

const contentCacheTtlSeconds = Number.parseInt(
    process.env.CONTENT_CACHE_TTL_SECONDS ?? "300",
    10
);

let contentRedis: Redis | null = null;

async function getContentRedis(): Promise<Redis | null> {
    if (contentRedis) return contentRedis;
    const uri = process.env.CONTENT_CACHE_REDIS_URL ?? process.env.REDIS_URL;
    if (!uri) return null;
    try {
        contentRedis = new Redis(uri, {
            lazyConnect: true,
            maxRetriesPerRequest: 1,
            connectTimeout: 2000,
        });
        await contentRedis.connect();
        return contentRedis;
    } catch {
        contentRedis = null;
        return null;
    }
}

function cacheKey(resource: string, path: string, query: Record<string, string>): string {
    const qs = Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => `${k}=${v}`)
        .sort()
        .join("&");
    return `content:${resource}:${path}?${qs}`;
}

async function cacheGet<T>(key: string): Promise<T | null> {
    const redis = await getContentRedis();
    if (!redis) return null;
    try {
        const raw = await redis.get(key);
        if (!raw) return null;
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
}

async function cacheSet(key: string, value: unknown, ttl: number): Promise<void> {
    const redis = await getContentRedis();
    if (!redis) return;
    try {
        await redis.set(key, JSON.stringify(value), "EX", ttl);
    } catch {
        // Cache write failure is non-fatal — continue without caching.
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Config
// ─────────────────────────────────────────────────────────────────────────────

export interface ContentConfig {
    /** Current content version exposed to clients (default: 1). */
    version: number;
    /** Active collection name (default: `defaultCollection`). */
    collection: string;
}

export interface LoadContentConfigOptions {
    /** Env var holding the CONTENT_VERSION integer (e.g. "CATEGORY_CONTENT_VERSION"). */
    versionEnv: string;
    /** Env var holding the active collection name (e.g. "CATEGORY_COLLECTION"). */
    collectionEnv: string;
    /** Collection used when the env var is unset (e.g. "categories"). */
    defaultCollection: string;
    /** Version used when the env var is unset (default: 1). */
    defaultVersion?: number;
}

/**
 * Read the content-version + active-collection pair from the environment at
 * boot. Drives the Mongoose collection (the version boundary) and the
 * `/version` endpoint / `X-Content-Version` header.
 */
export function loadContentConfig(opts: LoadContentConfigOptions): ContentConfig {
    const defaultVersion = opts.defaultVersion ?? 1;

    const raw = process.env[opts.versionEnv];
    const version = raw === undefined || raw === "" ? defaultVersion : Number.parseInt(raw, 10);
    const versionOrDefault = Number.isNaN(version) ? defaultVersion : version;

    return {
        version: versionOrDefault,
        collection: process.env[opts.collectionEnv] || opts.defaultCollection,
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// MongoDB connection with retry/backoff and pooling
// ─────────────────────────────────────────────────────────────────────────────

export interface ConnectMongoOptions {
    /** Env var name containing the MongoDB URI. */
    envVar: string;
    /** Human-readable label for logs. */
    label: string;
    /** Max connection pool size (default: 10). */
    maxPoolSize?: number;
    /** Min connection pool size (default: 2). */
    minPoolSize?: number;
    /** Socket timeout in ms (default: 30000). */
    socketTimeoutMS?: number;
    /** Connection timeout in ms (default: 10000). */
    connectTimeoutMS?: number;
    /** Max idle time for connections in ms (default: 30000). */
    maxIdleTimeMS?: number;
    /** Max time to wait for a connection from the pool in ms (default: 5000). */
    waitQueueTimeoutMS?: number;
    /** Max retry attempts (default: 5). */
    maxRetries?: number;
    /** Base retry delay in ms (default: 1000). */
    retryBaseDelayMs?: number;
}

/**
 * Connect to the service's MongoDB with retry logic and connection pooling.
 * Throws if `envVar` is unset or connection fails after retries.
 */
export async function connectMongo(opts: ConnectMongoOptions): Promise<void> {
    const uri = process.env[opts.envVar];
    if (!uri) {
        throw new Error(`${opts.envVar} not defined!`);
    }

    const maxPoolSize = opts.maxPoolSize ?? 10;
    const minPoolSize = opts.minPoolSize ?? 2;
    const socketTimeoutMS = opts.socketTimeoutMS ?? 30000;
    const connectTimeoutMS = opts.connectTimeoutMS ?? 10000;
    const maxIdleTimeMS = opts.maxIdleTimeMS ?? 30000;
    const waitQueueTimeoutMS = opts.waitQueueTimeoutMS ?? 5000;
    const maxRetries = opts.maxRetries ?? 5;
    const retryBaseDelayMs = opts.retryBaseDelayMs ?? 1000;

    const mongoOpts: ConnectOptions = {
        maxPoolSize,
        minPoolSize,
        socketTimeoutMS,
        connectTimeoutMS,
        serverSelectionTimeoutMS: connectTimeoutMS,
        maxIdleTimeMS,
        waitQueueTimeoutMS,
    };

    let attempt = 0;
    while (true) {
        try {
            await mongoose.connect(uri, mongoOpts);
            console.log(`Connected to ${opts.label} MongoDB! (pool: ${minPoolSize}-${maxPoolSize})`);
            return;
        } catch (err) {
            attempt++;
            if (attempt >= maxRetries) {
                throw new Error(`Failed to connect to ${opts.label} MongoDB after ${maxRetries} attempts: ${err}`);
            }
            const delay = retryBaseDelayMs * Math.pow(2, attempt - 1);
            console.warn(`[${opts.label}] MongoDB connection failed (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms:`, err);
            await new Promise((r) => setTimeout(r, delay));
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Model factory
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build a typed Mongoose model bound to the env-driven active collection.
 * Keep the unique schema fields in `fields`; the collection pointer and the
 * `InferSchemaType`/`model<>` wrapper boilerplate live here.
 */
export function createContentModel<TSchema extends Schema = Schema>(opts: {
    modelName: string;
    collectionEnv: string;
    defaultCollection: string;
    fields: SchemaDefinition;
    timestamps?: boolean;
    /**
     * Compound indexes to create on the schema. Each entry is an array of
     * field names; an ascending compound index is created for each.
     * e.g. `indexes: [["categoryId", "unitId"]]` → `{ categoryId: 1, unitId: 1 }`
     */
    indexes?: string[][];
}): Model<InferSchemaType<TSchema>> {
    const collection = process.env[opts.collectionEnv] || opts.defaultCollection;
    const schema = new Schema(opts.fields, {
        collection,
        timestamps: opts.timestamps ?? false,
    }) as TSchema;

    // Create compound indexes so filtered queries (e.g. find by categoryId +
    // unitId) use an index scan instead of a collection scan.
    if (opts.indexes) {
        for (const indexFields of opts.indexes) {
            const spec: Record<string, 1 | -1> = {};
            for (const field of indexFields) {
                spec[field] = 1;
            }
            schema.index(spec);
        }
    }

    return model<InferSchemaType<TSchema>>(opts.modelName, schema);
}

// ─────────────────────────────────────────────────────────────────────────────
// Request validation schemas
// ─────────────────────────────────────────────────────────────────────────────

/** Pagination query params schema. */
export const PaginationQuerySchema = z.object({
    limit: z.coerce.number().int().positive().max(100).default(50),
    offset: z.coerce.number().int().nonnegative().default(0),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

/** Validate and parse pagination params from request query. */
export function parsePaginationQuery(req: Request): PaginationQuery {
    return PaginationQuerySchema.parse(req.query);
}

// ─────────────────────────────────────────────────────────────────────────────
// Controllers
// ─────────────────────────────────────────────────────────────────────────────

export interface ContentControllerOptions {
    /** The service model (from `createContentModel`). */
    model: Model<any>;
    /** Resource name used in /version + error messages (e.g. "category"). */
    resource: string;
    /** Runtime content config (from `loadContentConfig`). */
    config: ContentConfig;
    /** Optional sort for the "get all" query — `{ position_at: 1 }` for category. */
    sort?: Record<string, 1 | -1>;
    /** Param key(s) used by the "by key(s)" route (e.g. ["categoryId","unitId"]). */
    paramKeys?: string[];
    /**
     * If true the by-key route uses `findOne` and returns a single doc
     * (category's `GET /api/category/:id` behavior). Default: false → array.
     */
    single?: boolean;
    /** Label strings used in errors (overrides defaults derived from `resource`). */
    messages?: {
        /** Shown when the "get all" query returns zero docs. */
        notFound?: string;
        /** Shown when a filter param is missing. */
        invalidParam?: string;
        /** Shown on internal errors. */
        serverError?: string;
    };
}

export interface ContentControllers {
    getVersion: RequestHandler;
    getAll: RequestHandler;
    getByKey: RequestHandler;
}

/**
 * Build the three standard content routes. Preserves current behavior:
 * - version route → `{ resource, version }`
 * - data routes → set `X-Content-Version`, return docs (404 on empty)
 * - `getByKey` supports both `/:categoryId` and `/:categoryId/:unitId`
 * - `getAll` now supports pagination via `?limit=&offset=`
 */
export function createContentControllers(opts: ContentControllerOptions): ContentControllers {
    const { model, resource, config, sort, paramKeys, messages, single } = opts;
    const notFound = messages?.notFound ?? `${capitalize(resource)}s not found!`;
    const invalidParam = messages?.invalidParam ?? "Invalid id!";
    const serverError = messages?.serverError ?? `Failed to fetch ${resource}s!`;

    const getVersion: RequestHandler = (_req, res) => {
        res.status(200).json({ resource, version: config.version });
    };

    const getAll: RequestHandler = async (req, res) => {
        try {
            const { limit, offset } = parsePaginationQuery(req);

            // Check cache first — key includes validated pagination params so
            // different pages are cached separately.
            const cacheKeyName = cacheKey(
                resource,
                req.path,
                { limit: String(limit), offset: String(offset) }
            );
            const cached = await cacheGet<{
                docs: unknown[];
                totalCount: number;
            }>(cacheKeyName);
            if (cached) {
                res.setHeader("X-Content-Version", String(config.version));
                res.setHeader("X-Total-Count", String(cached.totalCount));
                return res.status(200).json(cached.docs);
            }

            let query = model.find({}).skip(offset).limit(limit);
            if (sort) query = query.sort(sort);
            const docs = await query.lean();

            if (docs.length === 0) {
                return res.status(404).json({ message: notFound });
            }

            // Total count for pagination. When we return fewer docs than the
            // requested limit, we are on the last page and can compute the
            // total exactly without a separate countDocuments query — saving
            // a round-trip to Mongo on the common case (clients paginating
            // to the end of a collection).
            let totalCount: number;
            if (docs.length < limit) {
                totalCount = offset + docs.length;
            } else {
                totalCount = await model.countDocuments({});
            }

            // Populate cache (non-fatal if it fails — degraded to uncached).
            await cacheSet(cacheKeyName, { docs, totalCount }, contentCacheTtlSeconds);

            res.setHeader("X-Content-Version", String(config.version));
            res.setHeader("X-Total-Count", String(totalCount));
            res.status(200).json(docs);
        } catch (err) {
            if (err instanceof z.ZodError) {
                return res.status(400).json({ errors: err.issues.map(e => ({ field: e.path.join("."), message: e.message })) });
            }
            console.error(`${capitalize(resource)} fetching error:`, err);
            res.status(500).json({ error: serverError });
        }
    };

    const getByKey: RequestHandler = async (req, res) => {
        const keys = paramKeys ?? ["id"];
        const filter: Record<string, unknown> = {};
        const paramValues: Record<string, string> = {};
        for (const key of keys) {
            const raw = req.params[key];
            // Express types can widen params to string | string[]; a named
            // param is always a single string, so unwrap defensively.
            const value = Array.isArray(raw) ? raw[0] : raw;
            if (!value) {
                return res.status(400).json({ message: `${invalidParam} (${key})` });
            }
            paramValues[key] = value;
            // The "id" route param maps to the document _id field.
            const field = key === "id" ? "_id" : key;
            // ObjectId-backed _id: reject non-ObjectId values up front so
            // mongoose never throws a CastError (invalid id → 404, never 500).
            if (field === "_id" && !mongoose.Types.ObjectId.isValid(value)) {
                return res.status(404).json({ message: notFound });
            }
            filter[field] = value;
        }

        // Check cache first.
        const cacheKeyName = cacheKey(resource, req.path, paramValues);
        const cached = await cacheGet<unknown>(cacheKeyName);
        if (cached !== null) {
            res.setHeader("X-Content-Version", String(config.version));
            return res.status(200).json(cached);
        }

        try {
            if (single) {
                const doc = await model.findOne(filter).lean();
                if (!doc) {
                    return res.status(404).json({ message: notFound });
                }
                // Populate cache (non-fatal if it fails).
                await cacheSet(cacheKeyName, doc, contentCacheTtlSeconds);
                res.setHeader("X-Content-Version", String(config.version));
                return res.status(200).json(doc);
            }

            let query = model.find(filter);
            if (sort) query = query.sort(sort);
            const docs = await query.lean();
            if (docs.length === 0) {
                return res.status(404).json({ message: notFound });
            }
            // Populate cache (non-fatal if it fails).
            await cacheSet(cacheKeyName, docs, contentCacheTtlSeconds);
            res.setHeader("X-Content-Version", String(config.version));
            res.status(200).json(docs);
        } catch (err) {
            console.error(`Get ${resource} by ids error:`, err);
            res.status(500).json({ message: `${serverError}` });
        }
    };

    return { getVersion, getAll, getByKey };
}

// ─────────────────────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────────────────────

export interface CreateContentRouterOptions {
    /** Public base path, e.g. "/api/category". */
    basePath: string;
    /** The three controllers from `createContentControllers`. */
    controllers: ContentControllers;
    /**
     * Param route suffix registered after `basePath` for `getByKey`.
     * Default: "/:categoryId/:unitId" — category overrides with "/:id".
     */
    paramRoute?: string;
}

/**
 * Build the content router. ⚠️ `/version` MUST be registered before the param
 * route(s), otherwise string ids swallow it.
 */
export function createContentRouter(opts: CreateContentRouterOptions): Router {
    const router = express.Router();
    const { basePath, controllers, paramRoute } = opts;
    const paramSuffix = paramRoute ?? "/:categoryId/:unitId";
    router.get(`${basePath}/version`, controllers.getVersion);
    router.get(basePath, controllers.getAll);
    router.get(`${basePath}${paramSuffix}`, controllers.getByKey);
    return router;
}

// ─────────────────────────────────────────────────────────────────────────────
// Error handler
// ─────────────────────────────────────────────────────────────────────────────

export interface ErrorHandlerOptions {
    /** Used in the log prefix (default: "Content Service"). */
    serviceLabel?: string;
}

import { createErrorResponse, createErrorDetail, ErrorCodes } from "./errors.js";

/** Standard 500 JSON error handler. */
export function createErrorHandler(opts: ErrorHandlerOptions = {}): (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
) => void {
    const label = opts.serviceLabel ?? "Content Service";
    return (err, _req, res, _next) => {
        console.error(`${label} error:`, err);
        res.status(500).json(
            createErrorResponse(createErrorDetail("Internal server error!", undefined, ErrorCodes.INTERNAL_ERROR))
        );
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────────────────────────────────────

export interface CorsOptions {
    /** Allowed origins (comma-separated). If not set, CORS is disabled. */
    allowedOrigins?: string;
    /** Allow credentials (cookies, auth headers). Default: false. */
    credentials?: boolean;
}

export interface BootstrapContentServiceOptions {
    /** Service router (built via `createContentRouter`). */
    router: Router;
    /** Env var with the Mongo URI (e.g. "CATEGORY_MONGO_URI"). */
    mongoEnvVar: string;
    /** Human label for the service (e.g. "Category"). */
    serviceName: string;
    /** Port used when `PORT` env is unset (e.g. 4000). */
    defaultPort: number;
    /** Label passed to `connectMongo` (defaults to `serviceName`). */
    mongoLabel?: string;
    /** CORS options. If not provided, CORS is disabled. */
    cors?: CorsOptions;
    /** MongoDB connection options (pooling, timeouts, retries). */
    mongo?: Omit<ConnectMongoOptions, "envVar" | "label">;
    /** Response body for the JSON 404 catch-all (default: `{ error: "Route not found!" }`). */
    notFoundBody?: unknown;
}

/**
 * Bootstrap a content service:
 *  1. Security headers (helmet), JSON body parser, restrictive CORS
 *  2. Router
 *  3. JSON 404 catch-all
 *  4. Error handler middleware
 *  5. Awaited `connectMongo()` with retry/backoff → `process.exit(1)` on boot failure
 *  6. Listen on PORT (default `defaultPort`), all interfaces
 */
export async function bootstrapContentService(opts: BootstrapContentServiceOptions): Promise<void> {
    const {
        router,
        mongoEnvVar,
        serviceName,
        defaultPort,
        mongoLabel,
        cors: corsOpts,
        mongo: mongoOpts,
        notFoundBody,
    } = opts;

    const app: Application = express();

    // Setup structured logging
    setupLogging({ serviceName, level: process.env.LOG_LEVEL || "info" });

    // Structured logging middleware (must be first to capture all requests)
    app.use(loggingMiddleware);

    // Security headers
    app.use(helmet({
        contentSecurityPolicy: false, // API services typically don't need CSP
        crossOriginEmbedderPolicy: false,
    }));

    app.set("trust proxy", 1);
    app.use(express.json({ limit: "1mb" }));

    // Restrictive CORS - only enabled if allowedOrigins provided
    if (corsOpts?.allowedOrigins) {
        const origins = corsOpts.allowedOrigins.split(",").map(o => o.trim()).filter(Boolean);
        app.use(cors({
            origin: origins,
            credentials: corsOpts.credentials ?? false,
        }));
    }

    app.use(router);
    app.use((_req, res) => {
        res.status(404).json(notFoundBody ?? { error: "Route not found!" });
    });
    app.use(createErrorHandler({ serviceLabel: serviceName }));

    const label = mongoLabel ?? serviceName;
    try {
        await connectMongo({
            envVar: mongoEnvVar,
            label,
            ...mongoOpts,
        });
    } catch (err) {
        console.error(`Failed to connect to ${label} MongoDB:`, err);
        process.exit(1);
    }

    const port: number = parseInt(process.env.PORT || String(defaultPort), 10);
    app.listen(port, "::", () => {
        console.log(`${serviceName} service listening on port ${port}.`);
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────────

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}