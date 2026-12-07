import type { Request, Response } from "express";
import type { AuthRequest } from "../middlewares/require-auth.js";
import { revokeToken } from "../services/token-blacklist.js";

export const signoutController = async (req: AuthRequest, res: Response) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.split(" ")[1];
        await revokeToken(token);
    }
    res.status(200).send({
        message: "Sign out successful",
        token: null
    });
};
