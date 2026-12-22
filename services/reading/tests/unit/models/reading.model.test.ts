import { describe, it, expect } from "@jest/globals";
import { Reading } from "../../../src/models/reading.model.js";

describe("Reading model", () => {
    it("Reading export is a model object", () => {
        expect(Reading).toBeDefined();
        expect(typeof Reading.find).toBe("function");
        expect(typeof Reading.findOne).toBe("function");
        expect(typeof Reading.countDocuments).toBe("function");
    });

    it("Reading model name is 'Reading'", () => {
        expect((Reading as any).modelName).toBe("Reading");
    });
});
