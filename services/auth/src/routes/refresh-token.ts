import { Router } from "express";
import { body } from "express-validator";
import { refreshTokenController } from "../controllers/refresh-token.controller.js";
import { validateAuth } from "../middlewares/validate-auth.js";
import { refreshTokenLimiter } from "../middlewares/rate-limit.js";
import { asyncHandler } from "../middlewares/async-handler.js";

const router = Router();

router.post(
  "/api/users/refresh-token",
  refreshTokenLimiter,
  [
    body("refresh_token")
      .isString()
      .isLength({ min: 10, max: 4096 })
      .withMessage("Invalid refresh token"),
  ],
  validateAuth,
  asyncHandler(refreshTokenController)
);

export { router as refreshTokenRouter };