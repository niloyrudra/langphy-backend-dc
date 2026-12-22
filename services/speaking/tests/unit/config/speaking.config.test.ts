import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (speaking)", () => {
    beforeEach(() => {
        delete process.env.SPEAKING_CONTENT_VERSION;
        delete process.env.SPEAKING_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "SPEAKING_CONTENT_VERSION",
            collectionEnv: "SPEAKING_COLLECTION",
            defaultCollection: "speakings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("speakings");
    });

    it("parses version from env var", () => {
        process.env.SPEAKING_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "SPEAKING_CONTENT_VERSION",
            collectionEnv: "SPEAKING_COLLECTION",
            defaultCollection: "speakings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.SPEAKING_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "SPEAKING_CONTENT_VERSION",
            collectionEnv: "SPEAKING_COLLECTION",
            defaultCollection: "speakings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.SPEAKING_COLLECTION = "speakings_v2";
        const config = loadContentConfig({
            versionEnv: "SPEAKING_CONTENT_VERSION",
            collectionEnv: "SPEAKING_COLLECTION",
            defaultCollection: "speakings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("speakings_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.SPEAKING_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "SPEAKING_CONTENT_VERSION",
            collectionEnv: "SPEAKING_COLLECTION",
            defaultCollection: "speakings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("speakings");
    });
});
