/**
 * Jest config for services/listening.
 */
const path = require("path");
const LISTENING_DIR = __dirname;
const REPO_ROOT = path.resolve(LISTENING_DIR, "..", "..");
const SHARED_SRC = path.join(REPO_ROOT, "shared", "src");

module.exports = {
    preset: "ts-jest",
    testEnvironment: "node",
    setupFiles: ["<rootDir>/tests/setup.ts"],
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
    transformIgnorePatterns: [
        "node_modules/(?!(mongoose|uuid)/)",
    ],
    moduleNameMapper: {
        "^(\\.{1,2}/.*)\\.js$": "$1",
        ["^@shared/(.*)$"]: path.join(SHARED_SRC, "$1"),
        ["^@langphy/shared$"]: path.join(REPO_ROOT, "shared", "index.ts"),
        ["^@langphy/shared/(.*)$"]: path.join(SHARED_SRC, "$1.ts"),
        "^uuid$": path.join(REPO_ROOT, "node_modules", "uuid", "dist", "index.js"),
        "^winston$": path.join(REPO_ROOT, "node_modules", "winston", "dist", "winston.js"),
    },
    clearMocks: true,
    testTimeout: 30000,
};
