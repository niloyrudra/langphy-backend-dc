import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (quiz)", () => {
    beforeEach(() => {
        delete process.env.QUIZ_CONTENT_VERSION;
        delete process.env.QUIZ_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "QUIZ_CONTENT_VERSION",
            collectionEnv: "QUIZ_COLLECTION",
            defaultCollection: "quizzes",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("quizzes");
    });

    it("parses version from env var", () => {
        process.env.QUIZ_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "QUIZ_CONTENT_VERSION",
            collectionEnv: "QUIZ_COLLECTION",
            defaultCollection: "quizzes",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.QUIZ_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "QUIZ_CONTENT_VERSION",
            collectionEnv: "QUIZ_COLLECTION",
            defaultCollection: "quizzes",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.QUIZ_COLLECTION = "quizzes_v2";
        const config = loadContentConfig({
            versionEnv: "QUIZ_CONTENT_VERSION",
            collectionEnv: "QUIZ_COLLECTION",
            defaultCollection: "quizzes",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("quizzes_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.QUIZ_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "QUIZ_CONTENT_VERSION",
            collectionEnv: "QUIZ_COLLECTION",
            defaultCollection: "quizzes",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("quizzes");
    });
});
