import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (category)", () => {
    beforeEach(() => {
        delete process.env.CATEGORY_CONTENT_VERSION;
        delete process.env.CATEGORY_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "CATEGORY_CONTENT_VERSION",
            collectionEnv: "CATEGORY_COLLECTION",
            defaultCollection: "categories",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("categories");
    });

    it("parses version from env var", () => {
        process.env.CATEGORY_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "CATEGORY_CONTENT_VERSION",
            collectionEnv: "CATEGORY_COLLECTION",
            defaultCollection: "categories",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.CATEGORY_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "CATEGORY_CONTENT_VERSION",
            collectionEnv: "CATEGORY_COLLECTION",
            defaultCollection: "categories",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.CATEGORY_COLLECTION = "categories_v2";
        const config = loadContentConfig({
            versionEnv: "CATEGORY_CONTENT_VERSION",
            collectionEnv: "CATEGORY_COLLECTION",
            defaultCollection: "categories",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("categories_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.CATEGORY_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "CATEGORY_CONTENT_VERSION",
            collectionEnv: "CATEGORY_COLLECTION",
            defaultCollection: "categories",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("categories");
    });
});
