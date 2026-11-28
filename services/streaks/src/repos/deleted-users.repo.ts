import { DeletedUsersModel } from "../models/deleted-users.model.js";
import type { PoolClient } from "pg";

/**
 * Public repo over DeletedUsersModel. Kept as a separate layer so
 * future soft-delete + outbox logic can compose without touching the
 * raw model.
 */
export class DeletedUsersRepo {
    static async insert(
        user_id: string,
        client?: PoolClient,
    ): Promise<void> {
        await DeletedUsersModel.insertDeletedUser(user_id, client);
    }

    static async exists(
        user_id: string,
        client?: PoolClient,
    ): Promise<boolean> {
        return await DeletedUsersModel.exists(user_id, client);
    }
}
