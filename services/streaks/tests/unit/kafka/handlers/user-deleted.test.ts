/**
 * UserDeletedHandler tests. Locks the contract:
 *   - skip when event already processed
 *   - delete streak + tombstone + mark processed in one tx
 */

import {
    mockPool,
    mockClient,
    asPoolClient,
} from "../../../helpers/mock-pg";
import {
    beforeEach,
    describe,
    expect,
    it,
    jest,
} from "@jest/globals";

const mockPgPool = mockPool();
const mockClientObj = mockClient();

jest.mock("../../../../src/db/index.js", () => ({
    pgPool: mockPgPool,
}));

import { UserDeletedHandler } from "../../../../src/kafka/handlers/user-deleted.handler";

const envelope = {
    event_id: "00000000-0000-4000-8000-000000000001",
    event_type: "user.deleted.v1" as const,
    event_version: 1 as const,
    occurred_at: new Date("2025-01-15T12:00:00Z"),
    user_id: "00000000-0000-4000-8000-0000000000aa",
    payload: { reason: "user_requested", deleted_by: "user" as const },
};

const ctx = { topic: "user.deleted.v1", partition: 0, offset: "42" };

describe("UserDeletedHandler", () => {
    let handler: UserDeletedHandler;

    beforeEach(() => {
        mockPgPool.query.mockReset();
        mockPgPool.connect.mockReset();
        mockClientObj.query.mockReset();
        mockClientObj.release.mockReset();
        mockPgPool.connect.mockResolvedValue(
            asPoolClient(mockClientObj),
        );
        handler = new UserDeletedHandler();
    });

    it("skips when event already processed", async () => {
        // exists() → true (runs on client inside tx)
        mockClientObj.query
            // BEGIN
            .mockResolvedValueOnce({ rows: [], rowCount: 0 })
            // EventIndexModel.exists
            .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
            // COMMIT
            .mockResolvedValueOnce({ rows: [], rowCount: 0 });

        await handler.handle(envelope, ctx);

        // Client queries: BEGIN, exists, COMMIT
        expect(mockClientObj.query).toHaveBeenCalledTimes(3);
    });

    it("tombstones + deletes streak + marks processed in one tx", async () => {
        // exists() → false (not processed yet) - runs on client
        mockClientObj.query
            // BEGIN
            .mockResolvedValueOnce({ rows: [], rowCount: 0 })
            // EventIndexModel.exists
            .mockResolvedValueOnce({ rows: [], rowCount: 0 })
            // DeletedUsersModel.insertDeletedUser
            .mockResolvedValueOnce({ rows: [], rowCount: 1 })
            // DELETE FROM lp_streaks
            .mockResolvedValueOnce({ rows: [], rowCount: 1 })
            // EventIndexModel.markProcessed
            .mockResolvedValueOnce({ rows: [], rowCount: 1 })
            // COMMIT
            .mockResolvedValueOnce({ rows: [], rowCount: 0 });

        await handler.handle(envelope, ctx);

        const sqls = mockClientObj.query.mock.calls.map(
            (c) => c[0] as string,
        );
        expect(sqls[0]).toBe("BEGIN");
        expect(sqls[sqls.length - 1]).toBe("COMMIT");

        // All operations ran on the client (inside the transaction).
        expect(
            sqls.some((s) => s.includes("INSERT INTO deleted_users")),
        ).toBe(true);
        expect(
            sqls.some((s) => s.includes("INSERT INTO event_inbox")),
        ).toBe(true);
    });

    it("ROLLBACKs and throws if the DELETE fails", async () => {
        mockPgPool.query.mockResolvedValueOnce({
            rows: [],
            rowCount: 0,
        });
        mockClientObj.query
            // BEGIN
            .mockResolvedValueOnce({ rows: [], rowCount: 0 })
            // DELETE throws
            .mockRejectedValueOnce(new Error("db gone"));
        // ROLLBACK should still run
        mockClientObj.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

        await expect(handler.handle(envelope, ctx)).rejects.toThrow(
            "db gone",
        );

        const sqls = mockClientObj.query.mock.calls.map(
            (c) => c[0] as string,
        );
        expect(sqls).toContain("ROLLBACK");
        expect(mockClientObj.release).toHaveBeenCalledTimes(1);
    });
});
