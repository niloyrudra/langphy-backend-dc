import type { Request, Response } from "express";
import type { AuthRequest } from "../middlewares/require-auth.js";
import { revokeToken } from "../services/token-blacklist.js";
import { RefreshTokenModel } from "../models/refresh-token.model.js";

export const signoutController = async (req: AuthRequest, res: Response) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.split(" ")[1];
        await revokeToken(token);
    }

    // Revoke the refresh token if provided in the body
    const { refresh_token } = req.body as { refresh_token?: string };
    if (refresh_token) {
        const tokenHash = RefreshTokenModel.hashToken(refresh_token);
        await RefreshTokenModel.revoke(tokenHash);
    }

    res.status(200).send({
        message: "Sign out successful",
        token: null,
    });
};
