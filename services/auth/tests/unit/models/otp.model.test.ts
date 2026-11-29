import { describe, it, expect, beforeEach, jest } from "@jest/globals";
import { mockPool, assertSqlContains } from "../../helpers/mock-pg.js";

const mockPgPool = mockPool();

jest.mock("../../../src/db/index.js", () => ({
    pgPool: mockPgPool,
}));

// Mock bcrypt to avoid slow hashing in tests
jest.mock("bcrypt", () => ({
    hash: jest.fn(async (otp: string) => `bcrypt$${otp}`),
    compare: jest.fn(async (otp: string, hash: string) => hash === `bcrypt$${otp}`),
}));

import { OtpModel } from "../../../src/models/otp.model.js";

describe("OtpModel", () => {
    beforeEach(() => {
        mockPgPool.query.mockReset();
        jest.clearAllMocks();
    });

    describe("generateOtp", () => {
        it("returns a 6-digit numeric string", () => {
            for (let i = 0; i < 50; i++) {
                const otp = OtpModel.generateOtp();
                expect(otp).toMatch(/^\d{6}$/);
                const n = parseInt(otp, 10);
                expect(n).toBeGreaterThanOrEqual(100_000);
                expect(n).toBeLessThan(1_000_000);
            }
        });

        it("uses crypto.randomInt (not Math.random)", () => {
            const spy = jest.spyOn(require("crypto"), "randomInt");
            OtpModel.generateOtp();
            expect(spy).toHaveBeenCalled();
            spy.mockRestore();
        });
    });

    describe("hash", () => {
        it("produces a bcrypt hash via mocked bcrypt", async () => {
            const hash = await OtpModel.hash("123456");
            expect(hash).toBe("bcrypt$123456");
        });
    });

    describe("verifyHash", () => {
        it("returns true when OTP matches hash", async () => {
            const result = await OtpModel.verifyHash("bcrypt$123456", "123456");
            expect(result).toBe(true);
        });

        it("returns false when OTP does not match hash", async () => {
            const result = await OtpModel.verifyHash("bcrypt$123456", "654321");
            expect(result).toBe(false);
        });
    });

    describe("upsert", () => {
        it("uses ON CONFLICT (email) DO UPDATE", async () => {
            mockPgPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
            await OtpModel.upsert("a@b.com", "123456");
            assertSqlContains(mockPgPool.query, "ON CONFLICT (email) DO UPDATE");
        });

        it("hashes OTP with bcrypt before storing", async () => {
            mockPgPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
            await OtpModel.upsert("a@b.com", "123456");
            const calls = mockPgPool.query.mock.calls;
            const params = calls[0][1] as unknown[];
            // params[1] should be the bcrypt hash
            expect(params[1]).toBe("bcrypt$123456");
        });
    });

    describe("verify (atomic SELECT + UPDATE)", () => {
        it("uses SELECT then UPDATE — no single UPDATE...RETURNING with hash", async () => {
            mockPgPool.query
                .mockResolvedValueOnce({ rows: [{ otp_hash: "bcrypt$123456" }], rowCount: 1 })  // SELECT
                .mockResolvedValueOnce({ rows: [], rowCount: 1 });  // UPDATE
            await OtpModel.verify("a@b.com", "123456");
            const calls = mockPgPool.query.mock.calls;
            expect(calls).toHaveLength(2);
            expect(calls[0][0]).toContain("SELECT otp_hash FROM otp_verifications");
            expect(calls[1][0]).toContain("UPDATE otp_verifications SET used = true");
        });

        it("returns true when OTP valid and marks used", async () => {
            mockPgPool.query
                .mockResolvedValueOnce({ rows: [{ otp_hash: "bcrypt$123456" }], rowCount: 1 })
                .mockResolvedValueOnce({ rows: [], rowCount: 1 });
            await expect(OtpModel.verify("a@b.com", "123456")).resolves.toBe(true);
        });

        it("returns false when OTP invalid", async () => {
            mockPgPool.query
                .mockResolvedValueOnce({ rows: [{ otp_hash: "bcrypt$123456" }], rowCount: 1 })
                .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // UPDATE not executed since verifyHash returns false
            // Note: verifyHash mock returns false for wrong OTP
            await expect(OtpModel.verify("a@b.com", "wrong")).resolves.toBe(false);
        });

        it("returns false when no OTP row found", async () => {
            mockPgPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
            await expect(OtpModel.verify("a@b.com", "123456")).resolves.toBe(false);
        });

        it("does NOT swallow DB errors", async () => {
            mockPgPool.query.mockRejectedValueOnce(new Error("db is down"));
            await expect(OtpModel.verify("a@b.com", "123456")).rejects.toThrow("db is down");
        });
    });

    describe("cleanup", () => {
        it("deletes by email", async () => {
            mockPgPool.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
            await OtpModel.cleanup("a@b.com");
            expect(mockPgPool.query.mock.calls[0][1]).toEqual(["a@b.com"]);
        });
    });
});