/**
 * Simple circuit breaker implementation for HTTP calls.
 * Prevents cascade failures when a downstream service is unhealthy.
 */

export enum CircuitState {
    CLOSED = "CLOSED",     // Normal operation, requests go through
    OPEN = "OPEN",         // Failing, requests blocked
    HALF_OPEN = "HALF_OPEN" // Testing if service recovered
}

export interface CircuitBreakerOptions {
    failureThreshold?: number;      // Failures before opening (default: 5)
    successThreshold?: number;      // Successes in half-open before closing (default: 2)
    timeout?: number;               // Time in ms before trying half-open (default: 30000)
    onStateChange?: (state: CircuitState) => void;
}

export class CircuitBreaker {
    private state = CircuitState.CLOSED;
    private failures = 0;
    private successes = 0;
    private lastFailureTime = 0;

    constructor(
        private readonly options: CircuitBreakerOptions = {}
    ) {
        this.options = {
            failureThreshold: 5,
            successThreshold: 2,
            timeout: 30000,
            ...options,
        };
    }

    getState(): CircuitState {
        if (this.state === CircuitState.OPEN) {
            if (Date.now() - this.lastFailureTime >= this.options.timeout!) {
                this.transitionToHalfOpen();
            }
        }
        return this.state;
    }

    async execute<T>(operation: () => Promise<T>): Promise<T> {
        const state = this.getState();
        if (state === CircuitState.OPEN) {
            throw new Error("Circuit breaker is OPEN - service unavailable");
        }

        try {
            const result = await operation();
            this.onSuccess();
            return result;
        } catch (error) {
            this.onFailure();
            throw error;
        }
    }

    private onSuccess(): void {
        this.failures = 0;
        if (this.state === CircuitState.HALF_OPEN) {
            this.successes++;
            if (this.successes >= this.options.successThreshold!) {
                this.transitionToClosed();
            }
        }
    }

    private onFailure(): void {
        this.failures++;
        this.lastFailureTime = Date.now();
        this.successes = 0;

        if (this.state === CircuitState.HALF_OPEN) {
            this.transitionToOpen();
        } else if (this.state === CircuitState.CLOSED && this.failures >= this.options.failureThreshold!) {
            this.transitionToOpen();
        }
    }

    private transitionToOpen(): void {
        this.state = CircuitState.OPEN;
        this.options.onStateChange?.(CircuitState.OPEN);
    }

    private transitionToHalfOpen(): void {
        this.state = CircuitState.HALF_OPEN;
        this.successes = 0;
        this.options.onStateChange?.(CircuitState.HALF_OPEN);
    }

    private transitionToClosed(): void {
        this.state = CircuitState.CLOSED;
        this.failures = 0;
        this.successes = 0;
        this.options.onStateChange?.(CircuitState.CLOSED);
    }

    reset(): void {
        this.state = CircuitState.CLOSED;
        this.failures = 0;
        this.successes = 0;
        this.lastFailureTime = 0;
    }
}