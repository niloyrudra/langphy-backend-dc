import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (writing)", () => {
    beforeEach(() => {
        delete process.env.WRITING_CONTENT_VERSION;
        delete process.env.WRITING_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "WRITING_CONTENT_VERSION",
            collectionEnv: "WRITING_COLLECTION",
            defaultCollection: "writings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("writings");
    });

    it("parses version from env var", () => {
        process.env.WRITING_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "WRITING_CONTENT_VERSION",
            collectionEnv: "WRITING_COLLECTION",
            defaultCollection: "writings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.WRITING_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "WRITING_CONTENT_VERSION",
            collectionEnv: "WRITING_COLLECTION",
            defaultCollection: "writings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.WRITING_COLLECTION = "writings_v2";
        const config = loadContentConfig({
            versionEnv: "WRITING_CONTENT_VERSION",
            collectionEnv: "WRITING_COLLECTION",
            defaultCollection: "writings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("writings_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.WRITING_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "WRITING_CONTENT_VERSION",
            collectionEnv: "WRITING_COLLECTION",
            defaultCollection: "writings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("writings");
    });
});
