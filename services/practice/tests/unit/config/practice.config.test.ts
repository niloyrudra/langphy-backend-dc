import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (practice)", () => {
    beforeEach(() => {
        delete process.env.PRACTICE_CONTENT_VERSION;
        delete process.env.PRACTICE_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "PRACTICE_CONTENT_VERSION",
            collectionEnv: "PRACTICE_COLLECTION",
            defaultCollection: "practices",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("practices");
    });

    it("parses version from env var", () => {
        process.env.PRACTICE_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "PRACTICE_CONTENT_VERSION",
            collectionEnv: "PRACTICE_COLLECTION",
            defaultCollection: "practices",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.PRACTICE_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "PRACTICE_CONTENT_VERSION",
            collectionEnv: "PRACTICE_COLLECTION",
            defaultCollection: "practices",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.PRACTICE_COLLECTION = "practices_v2";
        const config = loadContentConfig({
            versionEnv: "PRACTICE_CONTENT_VERSION",
            collectionEnv: "PRACTICE_COLLECTION",
            defaultCollection: "practices",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("practices_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.PRACTICE_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "PRACTICE_CONTENT_VERSION",
            collectionEnv: "PRACTICE_COLLECTION",
            defaultCollection: "practices",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("practices");
    });
});
