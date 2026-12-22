import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (unit)", () => {
    beforeEach(() => {
        delete process.env.UNIT_CONTENT_VERSION;
        delete process.env.UNIT_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "UNIT_CONTENT_VERSION",
            collectionEnv: "UNIT_COLLECTION",
            defaultCollection: "units",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("units");
    });

    it("parses version from env var", () => {
        process.env.UNIT_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "UNIT_CONTENT_VERSION",
            collectionEnv: "UNIT_COLLECTION",
            defaultCollection: "units",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.UNIT_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "UNIT_CONTENT_VERSION",
            collectionEnv: "UNIT_COLLECTION",
            defaultCollection: "units",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.UNIT_COLLECTION = "units_v2";
        const config = loadContentConfig({
            versionEnv: "UNIT_CONTENT_VERSION",
            collectionEnv: "UNIT_COLLECTION",
            defaultCollection: "units",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("units_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.UNIT_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "UNIT_CONTENT_VERSION",
            collectionEnv: "UNIT_COLLECTION",
            defaultCollection: "units",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("units");
    });
});
