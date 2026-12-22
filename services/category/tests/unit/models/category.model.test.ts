import { describe, it, expect } from "@jest/globals";
import { Category } from "../../../src/models/category.model.js";

describe("Category model", () => {
    it("Category export is a model object", () => {
        expect(Category).toBeDefined();
        expect(typeof Category.find).toBe("function");
        expect(typeof Category.findOne).toBe("function");
        expect(typeof Category.countDocuments).toBe("function");
    });

    it("Category model name is 'Category'", () => {
        expect((Category as any).modelName).toBe("Category");
    });
});
