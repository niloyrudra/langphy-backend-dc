import { Router } from "express";
import { signoutController } from "../controllers/signout.controller.js";
import { requireAuth } from "../middlewares/require-auth.js";
import { asyncHandler } from "../middlewares/async-handler.js";

const router = Router();

router.post("/api/users/signout", requireAuth, asyncHandler(signoutController));

export { router as signOutRouter };

