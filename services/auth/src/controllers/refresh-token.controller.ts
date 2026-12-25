import type { Request, Response } from "express";
import { signJwt } from "@langphy/shared";
import { RefreshTokenModel } from "../models/refresh-token.model.js";
import { BadRequestError } from "../errors/bad-request-errors.js";
import { DeletedUsersRepo } from "../repos/deleted-users.repo.js";

/** Access token TTL — short-lived (1 hour). */
const ACCESS_TOKEN_TTL = "1h";
/** Refresh token TTL — 30 days. */
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export const refreshTokenController = async (req: Request, res: Response) => {
  const { refresh_token } = req.body as { refresh_token?: string };

  if (!refresh_token || typeof refresh_token !== "string") {
    throw new BadRequestError("Refresh token is required.");
  }

  const tokenHash = RefreshTokenModel.hashToken(refresh_token);

  // Rotate: revoke old, issue new
  const rotated = await RefreshTokenModel.rotate(
    tokenHash,
    REFRESH_TOKEN_TTL_SECONDS
  );

  if (!rotated) {
    throw new BadRequestError("Invalid or expired refresh token.");
  }

  // Check if user has been deleted
  if (await DeletedUsersRepo.exists(rotated.userId)) {
    throw new BadRequestError("Account has been deleted.");
  }

  const accessToken = signJwt(
    {
      id: rotated.userId,
    },
    { expiresIn: ACCESS_TOKEN_TTL }
  );

  res.status(200).json({
    message: "Token refreshed successfully.",
    accessToken,
    refreshToken: rotated.token,
  });
};