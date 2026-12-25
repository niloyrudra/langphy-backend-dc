import { Router } from "express";
import { body } from "express-validator";
import { signinController } from "../controllers/signin.controller.js";
import { validateAuth } from "../middlewares/validate-auth.js";
import { signinLimiter } from "../middlewares/rate-limit.js";
import { asyncHandler } from "../middlewares/async-handler.js";

const router = Router();

router.post(
    "/api/users/signin",
    signinLimiter,
    [
        body("email").isEmail().withMessage("Email must be valid"),
        body("password").trim().notEmpty().withMessage("Password must be supplied"),
    ],
    validateAuth,
    asyncHandler(signinController)
);

export { router as signInRouter };