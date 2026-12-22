import { describe, it, expect } from "@jest/globals";
import { Speaking } from "../../../src/models/speaking.model.js";

describe("Speaking model", () => {
    it("Speaking export is a model object", () => {
        expect(Speaking).toBeDefined();
        expect(typeof Speaking.find).toBe("function");
        expect(typeof Speaking.findOne).toBe("function");
        expect(typeof Speaking.countDocuments).toBe("function");
    });

    it("Speaking model name is 'Speaking'", () => {
        expect((Speaking as any).modelName).toBe("Speaking");
    });
});
