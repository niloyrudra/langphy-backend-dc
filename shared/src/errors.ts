/**
 * Standardized error response utilities.
 * All services should use these to ensure consistent error shapes.
 */

export interface ErrorDetail {
    message: string;
    field?: string;
    code?: string;
}

export interface StandardErrorResponse {
    errors: ErrorDetail[];
}

/**
 * Create a standardized error response.
 */
export function createErrorResponse(
    errors: ErrorDetail | ErrorDetail[]
): StandardErrorResponse {
    const errorArray = Array.isArray(errors) ? errors : [errors];
    return { errors: errorArray };
}

/**
 * Create a single error detail.
 */
export function createErrorDetail(
    message: string,
    field?: string,
    code?: string
): ErrorDetail {
    return { message, ...(field && { field }), ...(code && { code }) };
}

/**
 * Create a validation error response from Zod issues.
 */
export function createZodErrorResponse(zodError: { issues: { path: (string | number)[]; message: string; code?: string }[] }): StandardErrorResponse {
    return {
        errors: zodError.issues.map((issue) => ({
            message: issue.message,
            field: issue.path.join("."),
            ...(issue.code && { code: issue.code }),
        })),
    };
}

/**
 * Common error codes.
 */
export const ErrorCodes = {
    UNAUTHORIZED: "UNAUTHORIZED",
    FORBIDDEN: "FORBIDDEN",
    NOT_FOUND: "NOT_FOUND",
    VALIDATION_ERROR: "VALIDATION_ERROR",
    RATE_LIMITED: "RATE_LIMITED",
    INTERNAL_ERROR: "INTERNAL_ERROR",
    SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
    TOKEN_REVOKED: "TOKEN_REVOKED",
    TOKEN_EXPIRED: "TOKEN_EXPIRED",
    INVALID_TOKEN: "INVALID_TOKEN",
} as const;

/**
 * Create standard error responses for common cases.
 */
export const StandardErrors = {
    unauthorized: (message = "Not Authorized") =>
        createErrorResponse(createErrorDetail(message, undefined, ErrorCodes.UNAUTHORIZED)),

    forbidden: (message = "Forbidden") =>
        createErrorResponse(createErrorDetail(message, undefined, ErrorCodes.FORBIDDEN)),

    notFound: (resource = "Resource", field?: string) =>
        createErrorResponse(createErrorDetail(`${resource} not found`, field, ErrorCodes.NOT_FOUND)),

    validationError: (message: string, field?: string) =>
        createErrorResponse(createErrorDetail(message, field, ErrorCodes.VALIDATION_ERROR)),

    rateLimited: (message = "Too many requests") =>
        createErrorResponse(createErrorDetail(message, undefined, ErrorCodes.RATE_LIMITED)),

    internalError: (message = "Something went wrong!") =>
        createErrorResponse(createErrorDetail(message, undefined, ErrorCodes.INTERNAL_ERROR)),

    serviceUnavailable: (message = "Service temporarily unavailable") =>
        createErrorResponse(createErrorDetail(message, undefined, ErrorCodes.SERVICE_UNAVAILABLE)),

    tokenRevoked: () =>
        createErrorResponse(createErrorDetail("Token has been revoked", undefined, ErrorCodes.TOKEN_REVOKED)),

    tokenExpired: () =>
        createErrorResponse(createErrorDetail("Token expired", undefined, ErrorCodes.TOKEN_EXPIRED)),

    invalidToken: (message = "Invalid token") =>
        createErrorResponse(createErrorDetail(message, undefined, ErrorCodes.INVALID_TOKEN)),
};