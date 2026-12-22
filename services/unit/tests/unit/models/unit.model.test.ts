import { describe, it, expect } from "@jest/globals";
import { Unit } from "../../../src/models/unit.model.js";

describe("Unit model", () => {
    it("Unit export is a model object", () => {
        expect(Unit).toBeDefined();
        expect(typeof Unit.find).toBe("function");
        expect(typeof Unit.findOne).toBe("function");
        expect(typeof Unit.countDocuments).toBe("function");
    });

    it("Unit model name is 'Unit'", () => {
        expect((Unit as any).modelName).toBe("Unit");
    });
});
