import { Router } from "express";
import { body } from "express-validator";
import {
    forgotPasswordController,
    resetPasswordByTokenController,
} from "../controllers/forgot-password.controller.js";
import { validateAuth } from "../middlewares/validate-auth.js";
import { resetPwLimiter } from "../middlewares/rate-limit.js";
import { asyncHandler } from "../middlewares/async-handler.js";

const router = Router();

// Public forgot-password flow (login-screen initiated). No auth required.

router.post(
    "/api/users/forgot-password",
    resetPwLimiter,
    [
        body("email")
            .isEmail()
            .normalizeEmail()
            .withMessage("Email must be valid!"),
    ],
    validateAuth,
    asyncHandler(forgotPasswordController)
);

router.post(
    "/api/users/profile/reset-password",
    resetPwLimiter,
    [
        body("email")
            .isEmail()
            .normalizeEmail()
            .withMessage("Email must be valid!"),
        body("token")
            .isString()
            .isLength({ min: 1, max: 128 })
            .withMessage("Reset token is required"),
        body("password")
            .trim()
            .isLength({ min: 8, max: 72 }) // 72 = bcrypt's input limit
            .withMessage("Password must be between 8 and 72 characters"),
    ],
    validateAuth,
    asyncHandler(resetPasswordByTokenController)
);

export { router as forgotPasswordRouter };
