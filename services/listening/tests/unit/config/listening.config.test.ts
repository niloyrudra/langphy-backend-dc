import { describe, it, expect, beforeEach } from "@jest/globals";
import { loadContentConfig } from "@langphy/shared/content";

describe("loadContentConfig (listening)", () => {
    beforeEach(() => {
        delete process.env.LISTENING_CONTENT_VERSION;
        delete process.env.LISTENING_COLLECTION;
    });

    it("returns defaults when env vars are unset", () => {
        const config = loadContentConfig({
            versionEnv: "LISTENING_CONTENT_VERSION",
            collectionEnv: "LISTENING_COLLECTION",
            defaultCollection: "listenings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
        expect(config.collection).toBe("listenings");
    });

    it("parses version from env var", () => {
        process.env.LISTENING_CONTENT_VERSION = "3";
        const config = loadContentConfig({
            versionEnv: "LISTENING_CONTENT_VERSION",
            collectionEnv: "LISTENING_COLLECTION",
            defaultCollection: "listenings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(3);
    });

    it("falls back to default version on invalid version string", () => {
        process.env.LISTENING_CONTENT_VERSION = "not-a-number";
        const config = loadContentConfig({
            versionEnv: "LISTENING_CONTENT_VERSION",
            collectionEnv: "LISTENING_COLLECTION",
            defaultCollection: "listenings",
            defaultVersion: 1,
        });
        expect(config.version).toBe(1);
    });

    it("uses collection from env var", () => {
        process.env.LISTENING_COLLECTION = "listenings_v2";
        const config = loadContentConfig({
            versionEnv: "LISTENING_CONTENT_VERSION",
            collectionEnv: "LISTENING_COLLECTION",
            defaultCollection: "listenings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("listenings_v2");
    });

    it("uses default collection when collection env is empty string", () => {
        process.env.LISTENING_COLLECTION = "";
        const config = loadContentConfig({
            versionEnv: "LISTENING_CONTENT_VERSION",
            collectionEnv: "LISTENING_COLLECTION",
            defaultCollection: "listenings",
            defaultVersion: 1,
        });
        expect(config.collection).toBe("listenings");
    });
});
