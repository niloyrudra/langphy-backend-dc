import { describe, it, expect } from "@jest/globals";
import { Quiz } from "../../../src/models/quiz.model.js";

describe("Quiz model", () => {
    it("Quiz export is a model object", () => {
        expect(Quiz).toBeDefined();
        expect(typeof Quiz.find).toBe("function");
        expect(typeof Quiz.findOne).toBe("function");
        expect(typeof Quiz.countDocuments).toBe("function");
    });

    it("Quiz model name is 'Quiz'", () => {
        expect((Quiz as any).modelName).toBe("Quiz");
    });
});
