import { describe, it, expect } from "@jest/globals";
import { Practice } from "../../../src/models/practice.model.js";

describe("Practice model", () => {
    it("Practice export is a model object", () => {
        expect(Practice).toBeDefined();
        expect(typeof Practice.find).toBe("function");
        expect(typeof Practice.findOne).toBe("function");
        expect(typeof Practice.countDocuments).toBe("function");
    });

    it("Practice model name is 'Practice'", () => {
        expect((Practice as any).modelName).toBe("Practice");
    });
});
