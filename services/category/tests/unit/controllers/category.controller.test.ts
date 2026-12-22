import { describe, it, expect, beforeEach, jest } from "@jest/globals";
import { createContentControllers, type ContentConfig } from "@langphy/shared/content";
import { mockModel } from "../../helpers/mock-mongoose.js";

const VALID_OBJECT_ID = "507f1f77bcf86cd799439011";

describe("Category controllers", () => {
    let model: any;
    let config: ContentConfig;

    beforeEach(() => {
        model = mockModel();
        config = { version: 2, collection: "categories" };
    });

    const makeRes = () => ({
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
        setHeader: jest.fn().mockReturnThis(),
    });

    const makeControllers = (overrides: Record<string, any> = {}) =>
        createContentControllers({
            model,
            resource: "category",
            config,
            messages: { notFound: "Categories not found!" },
            ...overrides,
        });

    describe("getVersion", () => {
        it("returns { resource, version }", () => {
            const { getVersion } = makeControllers();
            const res = makeRes();
            (getVersion as any)({} as any, res);
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({ resource: "category", version: 2 });
        });
    });

    describe("getAll", () => {
        it("returns docs with pagination headers on success", async () => {
            const docs = [{ id: "1", title: "A" }, { id: "2", title: "B" }];
            const query = {
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue(docs),
            };
            model.find.mockReturnValue(query);
            model.countDocuments.mockResolvedValue(2);

            const { getAll } = makeControllers({ sort: { position_at: 1 } });
            const req: any = { query: {}, path: "/api/category" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(model.find).toHaveBeenCalledWith({});
            expect(query.sort).toHaveBeenCalledWith({ position_at: 1 });
            expect(query.lean).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(docs);
            expect(res.setHeader).toHaveBeenCalledWith("X-Content-Version", "2");
            expect(res.setHeader).toHaveBeenCalledWith("X-Total-Count", "2");
        });

        it("computes totalCount from offset + docs.length on last page", async () => {
            const docs = [{ id: "1", title: "A" }];
            const query = {
                skip: jest.fn().mockReturnThis(),
                limit: jest.fn().mockReturnThis(),
                sort: jest.fn().mockReturnThis(),
                lean: (jest.fn() as any).mockResolvedValue(docs),
            };
            model.find.mockReturnValue(query);

            const { getAll } = makeControllers();
            const req: any = { query: { limit: "50", offset: "0" }, path: "/api/category" };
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
            const req: any = { query: {}, path: "/api/category" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ message: "Categories not found!" });
        });

        it("returns 400 on Zod validation error", async () => {
            const { getAll } = makeControllers();
            const req: any = { query: { limit: "not-a-number" }, path: "/api/category" };
            const res = makeRes();

            await (getAll as any)(req, res);

            expect(res.status).toHaveBeenCalledWith(400);
        });
    });

    describe("getByKey (single)", () => {
        it("returns doc on success", async () => {
            const doc = { id: VALID_OBJECT_ID, title: "A", slug: "a", position_at: 1 };
            model.findOne.mockReturnValue({ lean: (jest.fn() as any).mockResolvedValue(doc) });

            const { getByKey } = makeControllers({
                single: true,
                paramKeys: ["id"],
            });
            const req: any = { params: { id: VALID_OBJECT_ID }, path: `/api/category/${VALID_OBJECT_ID}` };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(model.findOne).toHaveBeenCalledWith({ _id: VALID_OBJECT_ID });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith(doc);
            expect(res.setHeader).toHaveBeenCalledWith("X-Content-Version", "2");
        });

        it("returns 404 when doc not found", async () => {
            model.findOne.mockReturnValue({ lean: (jest.fn() as any).mockResolvedValue(null) });

            const { getByKey } = makeControllers({
                single: true,
                paramKeys: ["id"],
            });
            const req: any = { params: { id: VALID_OBJECT_ID }, path: `/api/category/${VALID_OBJECT_ID}` };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ message: "Categories not found!" });
        });

        it("returns 404 for invalid ObjectId without calling findOne", async () => {
            const { getByKey } = makeControllers({
                single: true,
                paramKeys: ["id"],
            });
            const req: any = { params: { id: "not-an-objectid" }, path: "/api/category/not-an-objectid" };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(model.findOne).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(404);
        });

        it("returns 400 when id param is missing", async () => {
            const { getByKey } = makeControllers({
                single: true,
                paramKeys: ["id"],
            });
            const req: any = { params: { id: "" }, path: "/api/category/" };
            const res = makeRes();

            await (getByKey as any)(req, res);

            expect(model.findOne).not.toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(400);
        });
    });
});
