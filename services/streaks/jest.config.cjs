/**
 * Jest config for services/streaks.
 *
 * Mirrors services/auth/jest.config.cjs. Tests run against a mocked
 * pgPool (see tests/helpers/mock-pg.ts) so no live database is needed.
 */
const path = require("path");
const STREAKS_DIR = __dirname;
const REPO_ROOT = path.resolve(STREAKS_DIR, "..", "..");
const SHARED_SRC = path.join(REPO_ROOT, "shared", "src");
const SHARED_DIST = path.join(REPO_ROOT, "shared", "dist");

module.exports = {
    preset: "ts-jest",
    testEnvironment: "node",
    testMatch: ["<rootDir>/tests/**/*.test.ts"],
    moduleFileExtensions: ["ts", "js", "json"],
    transform: {
        "^.+\\.ts$": [
            "ts-jest",
            {
                tsconfig: "<rootDir>/tsconfig.test.json",
                useESM: false,
            },
        ],
    },
    moduleNameMapper: {
        "^(\\.{1,2}/.*)\\.js$": "$1",
        ["^@shared/(.*)$"]: path.join(SHARED_SRC, "$1"),
        ["^@langphy/shared$"]: path.join(REPO_ROOT, "shared", "index.ts"),
        ["^@langphy/shared/(.*)$"]: path.join(SHARED_SRC, "$1.ts"),
    },
    clearMocks: true,
    setupFilesAfterEnv: ["<rootDir>/tests/setup.ts"],
};