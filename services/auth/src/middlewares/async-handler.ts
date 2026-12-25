import type { Request, Response, NextFunction, RequestHandler } from "express";

/**
 * Wraps an async Express route handler so that thrown errors (including
 * `CustomError` subclasses like `BadRequestError`) are forwarded to
 * `next(err)` and reach the global `errorHandler` — instead of becoming
 * unhandled rejections that crash the Node process (Express 4 does not
 * forward async handler rejections to error middleware).
 *
 * Usage:
 *   router.post("/path", limiter, [...validators], validateAuth,
 *     asyncHandler(myController));
 */
export function asyncHandler(
    fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}
