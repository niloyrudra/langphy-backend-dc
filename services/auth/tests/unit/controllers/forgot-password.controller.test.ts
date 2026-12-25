import { mockPool } from "../../helpers/mock-pg.js";
import { describe, expect, it, jest, beforeEach } from "@jest/globals";

const mockPgPool = mockPool();

jest.mock("../../../src/db/index.js", () => ({ pgPool: mockPgPool }));
jest.mock("../../../src/services/email.service.js", () => ({
    sendResetPasswordEmail: jest.fn(),
}));

import { UserModel } from "../../../src/models/user.model.js";
import { PasswordResetTokenModel } from "../../../src/models/password-reset-token.model.js";
import { sendResetPasswordEmail } from "../../../src/services/email.service.js";
import {
    forgotPasswordController,
    resetPasswordByTokenController,
} from "../../../src/controllers/forgot-password.controller.js";

describe("forgotPasswordController — public forgot password (anti-enumeration)", () => {
    const email = "reset@test.local";

    beforeEach(() => {
        mockPgPool.query.mockReset();
        jest.restoreAllMocks();
        // Default: no user found
        jest.spyOn(UserModel, "findByEmail").mockResolvedValue(null);
        jest.spyOn(PasswordResetTokenModel, "upsert").mockResolvedValue(undefined);
    });

    const makeRes = () => ({
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        send: jest.fn(),
    });

    it("returns 200 and does NOT mint a token when email is unknown (anti-enumeration)", async () => {
        const res = makeRes();
        await forgotPasswordController(
            { body: { email: "nobody@test.local" } } as any,
            res as any
        );
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ message: expect.stringContaining("reset code") })
        );
        expect(PasswordResetTokenModel.upsert).not.toHaveBeenCalled();
        expect(sendResetPasswordEmail).not.toHaveBeenCalled();
    });

    it("returns 200 and mints + emails a token when email exists", async () => {
        jest.spyOn(UserModel, "findByEmail").mockResolvedValue({
            id: "00000000-0000-4000-8000-00000000aa00",
            email,
            password: "$2b$12$hash",
            provider: "email",
            provider_user_id: null,
            created_at: new Date(),
            updated_at: new Date(),
        } as any);
        jest.spyOn(PasswordResetTokenModel, "upsert").mockResolvedValue(undefined);

        const res = makeRes();
        await forgotPasswordController({ body: { email } } as any, res as any);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ message: expect.stringContaining("reset code") })
        );
        expect(PasswordResetTokenModel.upsert).toHaveBeenCalledWith(email, expect.any(String));
        expect(sendResetPasswordEmail).toHaveBeenCalledWith(email, expect.any(String));
    });

    it("throws BadRequestError when email is missing", async () => {
        const res = makeRes();
        await expect(
            forgotPasswordController({ body: {} } as any, res as any)
        ).rejects.toThrow("Email is required");
    });
});

describe("resetPasswordByTokenController — public reset password", () => {
    const email = "reset@test.local";
    const token = "abcdef1234567890";
    const newPassword = "NewPassword123!";

    beforeEach(() => {
        mockPgPool.query.mockReset();
        jest.restoreAllMocks();
        jest.spyOn(PasswordResetTokenModel, "verify").mockResolvedValue(true);
        jest.spyOn(UserModel, "resetPasswordByEmail").mockResolvedValue({
            id: "00000000-0000-4000-8000-00000000aa00",
            email,
            provider: "email",
            created_at: new Date(),
        } as any);
    });

    const makeRes = () => ({
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        send: jest.fn(),
    });

    it("verifies the token, resets the password and returns 200", async () => {
        const verifySpy = jest.spyOn(PasswordResetTokenModel, "verify").mockResolvedValue(true);
        const resetSpy = jest.spyOn(UserModel, "resetPasswordByEmail").mockResolvedValue({
            id: "user-1", email, provider: "email", created_at: new Date(),
        } as any);

        const res = makeRes();
        await resetPasswordByTokenController(
            { body: { email, token, password: newPassword } } as any,
            res as any
        );

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ message: "Password reset successfully!" })
        );
        expect(verifySpy).toHaveBeenCalledWith(email, token);
        expect(resetSpy).toHaveBeenCalledWith(email, newPassword);
    });

    it("returns a generic error when the token is invalid/expired/used (verify returns false)", async () => {
        jest.spyOn(PasswordResetTokenModel, "verify").mockResolvedValue(false);

        const res = makeRes();
        await expect(
            resetPasswordByTokenController(
                { body: { email, token, password: newPassword } } as any,
                res as any
            )
        ).rejects.toThrow("Invalid or expired reset token.");

        // Password must NOT be updated when the token is invalid.
        expect(UserModel.resetPasswordByEmail).not.toHaveBeenCalled();
    });

    it("throws BadRequestError when required fields are missing", async () => {
        const res = makeRes();
        await expect(
            resetPasswordByTokenController({ body: {} } as any, res as any)
        ).rejects.toThrow("Email, reset token and new password are required");
    });

    it("propagates 'User not found' when the email no longer exists", async () => {
        jest.spyOn(UserModel, "resetPasswordByEmail").mockRejectedValue(
            new Error("User not found!")
        );

        const res = makeRes();
        await expect(
            resetPasswordByTokenController(
                { body: { email, token, password: newPassword } } as any,
                res as any
            )
        ).rejects.toThrow("User not found!");
    });
});
