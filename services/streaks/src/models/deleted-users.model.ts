import { pgPool } from "../db/index.js";
import type { PoolClient } from "pg";

export class DeletedUsersModel {
    static async insertDeletedUser(
        user_id: string,
        client?: PoolClient,
    ): Promise<void> {
        const exec = client ?? pgPool;
        await exec.query(
            `
            INSERT INTO deleted_users (user_id, deleted_at)
            VALUES ($1, NOW())
            ON CONFLICT (user_id) DO NOTHING
            `,
            [user_id],
        );
    }

    static async exists(
        user_id: string,
        client?: PoolClient,
    ): Promise<boolean> {
        const exec = client ?? pgPool;
        const result = await exec.query(
            `
            SELECT 1 FROM deleted_users WHERE user_id = $1
            `,
            [user_id],
        );

        return result.rowCount! > 0;
    }
}