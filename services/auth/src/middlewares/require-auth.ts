import type { Request, Response, NextFunction } from "express";
import { verifyJwt } from "@langphy/shared";
import type { JsonWebTokenError } from "jsonwebtoken";

interface JwtPayload {
    id: string;
    email: string;
    created_at: string;
};

export interface AuthRequest extends Request {
    user?: JwtPayload;
};

export const requireAuth = ( req: AuthRequest, res: Response, next: NextFunction ) => {
    const authHeader = req.headers.authorization;

    if( !authHeader?.startsWith("Bearer ") ) {
        return res.status(401).json({
            errors: [{
                message: "Not Authorized"
            }],
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        const payload = verifyJwt<JwtPayload>(token);

        req.user = payload;
        next();
    }
    catch(error) {
        const err = error as JsonWebTokenError;
        let message = "Invalid token";
        if (err.name === "TokenExpiredError") message = "Token expired";
        else if (err.name === "JsonWebTokenError" && err.message.includes("audience")) message = "Invalid token audience";
        else if (err.name === "JsonWebTokenError" && err.message.includes("issuer")) message = "Invalid token issuer";

        return res.status(401).json({
            errors: [{
                message
            }],
        });
    }
};
