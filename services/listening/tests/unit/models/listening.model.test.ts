import { describe, it, expect } from "@jest/globals";
import { Listening } from "../../../src/models/listening.model.js";

describe("Listening model", () => {
    it("Listening export is a model object", () => {
        expect(Listening).toBeDefined();
        expect(typeof Listening.find).toBe("function");
        expect(typeof Listening.findOne).toBe("function");
        expect(typeof Listening.countDocuments).toBe("function");
    });

    it("Listening model name is 'Listening'", () => {
        expect((Listening as any).modelName).toBe("Listening");
    });
});
