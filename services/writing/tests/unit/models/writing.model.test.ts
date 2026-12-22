import { describe, it, expect } from "@jest/globals";
import { Writing } from "../../../src/models/writing.model.js";

describe("Writing model", () => {
    it("Writing export is a model object", () => {
        expect(Writing).toBeDefined();
        expect(typeof Writing.find).toBe("function");
        expect(typeof Writing.findOne).toBe("function");
        expect(typeof Writing.countDocuments).toBe("function");
    });

    it("Writing model name is 'Writing'", () => {
        expect((Writing as any).modelName).toBe("Writing");
    });
});
