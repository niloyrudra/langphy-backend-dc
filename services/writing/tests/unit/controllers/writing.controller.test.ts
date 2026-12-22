import { describe, it, expect, beforeEach, jest } from "@jest/globals";
import { createContentControllers, type ContentConfig } from "@langphy/shared/content";
import { mockModel } from "../../helpers/mock-mongoose.js";

describe("Writing controllers", () => {
    let model: any;
    let config: ContentConfig;

    beforeEach(() => {
        model = mockModel();
        config = { version: 2, collection: "writings" };
    });

    const makeRes = () => ({
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
        setHeader: jest.fn().mockReturnThis(),
    });

    const makeControllers = (overrides: Record<string, any> = {}) =>
        createContentControllers({
            model,
            resource: "writing",
            config,
            messages: { notFound: "Writing Lessons not found!" },
            ...overrides,
        });

    describe("getVersion", () => {
        it("returns { resource, version }", () => {
            const { getVersion } = makeControllers();
            const res = makeRes();
            (getVersion as any)({} as any, res);
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({ resource: "writing", version: 2 });
        });
    });

    describe("getAll", () => {
        it("returns docs with pagination headers on success", async () => {
            const docs = [{ id: "1", categoryId: "cat1", unitId: "u1", phrase: "Ich schreibe" }, { id: "2", categoryId: "cat1", unitId: "u1", phrase: "Du schreibst" }];
            const query = {
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue(docs),
            };
            model.find.mockReturnValue(query);
            model.countDocuments.mockResolvedValue(2);

            const { getAll } = makeControllers();
            const req: any = { query: {}, path: "/api/writing" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(model.find).toHaveBeenCalledWith({});
            expect(query.lean).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(docs);
            expect(res.setHeader).toHaveBeenCalledWith("X-Content-Version", "2");
            expect(res.setHeader).toHaveBeenCalledWith("X-Total-Count", "2");
        });

        it("computes totalCount from offset + docs.length on last page", async () => {
            const docs = [{ id: "1", categoryId: "cat1", unitId: "u1", phrase: "Ich schreibe" }];
            const query = {
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue(docs),
            };
            model.find.mockReturnValue(query);

            const { getAll } = makeControllers();
            const req: any = { query: { limit: "50", offset: "0" }, path: "/api/writing" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(model.countDocuments).not.toHaveBeenCalled();
            expect(res.setHeader).toHaveBeenCalledWith("X-Total-Count", "1");
        });

        it("returns 404 when no docs found", async () => {
            const query = {
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue([]),
            };
            model.find.mockReturnValue(query);

            const { getAll } = makeControllers();
            const req: any = { query: {}, path: "/api/writing" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ message: "Writing Lessons not found!" });
        });

        it("returns 400 on Zod validation error", async () => {
            const { getAll } = makeControllers();
            const req: any = { query: { limit: "not-a-number" }, path: "/api/writing" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe("getByKey (by categoryId, unitId)", () => {
        it("returns docs on success", async () => {
            const docs = [{ id: "1", categoryId: "cat1", unitId: "u1", phrase: "Brief schreiben", slug: "brief-schreiben" }];
            model.find.mockReturnValue({
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue(docs),
            });

            const { getByKey } = makeControllers({
                paramKeys: ["categoryId", "unitId"],
            });
            const req: any = { params: { categoryId: "cat1", unitId: "u1" }, path: "/api/writing/cat1/u1" };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(model.find).toHaveBeenCalledWith({ categoryId: "cat1", unitId: "u1" });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(docs);
            expect(res.setHeader).toHaveBeenCalledWith("X-Content-Version", "2");
        });

        it("returns 404 when no docs found", async () => {
            model.find.mockReturnValue({
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue([]),
            });

            const { getByKey } = makeControllers({
                paramKeys: ["categoryId", "unitId"],
            });
            const req: any = { params: { categoryId: "missing", unitId: "u1" }, path: "/api/writing/missing/u1" };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ message: "Writing Lessons not found!" });
        });

        it("returns 400 when a param is missing", async () => {
            const { getByKey } = makeControllers({
                paramKeys: ["categoryId", "unitId"],
            });
            const req: any = { params: { categoryId: "", unitId: "u1" }, path: "/api/writing//u1" };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(model.find).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });
});
