import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (reading)", () => {
    beforeEach(() => {
        delete process.env.READING_CONTENT_VERSION;
        delete process.env.READING_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "READING_CONTENT_VERSION",
            collectionEnv: "READING_COLLECTION",
            defaultCollection: "readings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("readings");
    });

    it("parses version from env var", () => {
        process.env.READING_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "READING_CONTENT_VERSION",
            collectionEnv: "READING_COLLECTION",
            defaultCollection: "readings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.READING_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "READING_CONTENT_VERSION",
            collectionEnv: "READING_COLLECTION",
            defaultCollection: "readings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.READING_COLLECTION = "readings_v2";
        const config = loadContentConfig({
            versionEnv: "READING_CONTENT_VERSION",
            collectionEnv: "READING_COLLECTION",
            defaultCollection: "readings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("readings_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.READING_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "READING_CONTENT_VERSION",
            collectionEnv: "READING_COLLECTION",
            defaultCollection: "readings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("readings");
    });
});
