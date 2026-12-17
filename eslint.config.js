import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// The pipeline passes the complexity threshold of .sdlc-agents.yml to the
// gates and to the hooks of agent sessions alike (QG-7.7, QG-7.12).
const maxComplexity = Number(process.env.SDLC_MAX_FUNCTION_COMPLEXITY ?? 10);

export default defineConfig(
  {
    ignores: [
      "coverage/",
      "**/dist/",
      "**/.expo/",
      "apps/mobile/android/",
      "apps/mobile/modules/*/android/build/",
      "test-results/",
      "playwright-report/",
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    // Size and complexity thresholds for SRP and KISS.
    rules: {
      complexity: ["error", maxComplexity],
      "max-depth": ["error", 4],
      "max-params": ["error", 4],
      "max-lines": [
        "error",
        { max: 300, skipBlankLines: true, skipComments: true },
      ],
      "max-lines-per-function": [
        "error",
        { max: 50, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    // The root tsconfig.json leaves out the Playwright config, so these files
    // are typed by the one in e2e/.
    files: ["e2e/**/*.ts", "playwright.config.ts"],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: "./e2e/tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx"],
    rules: { "max-lines-per-function": "off" },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: { process: "readonly", console: "readonly", URL: "readonly" },
    },
  },
  {
    files: ["apps/*/metro.config.js", "apps/mobile/with-android-privacy.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        require: "readonly",
        module: "writable",
        __dirname: "readonly",
      },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Native entry points are resolved by Metro only, never by web or Vitest.
    files: ["apps/mobile/src/**"],
    ignores: [
      "apps/mobile/src/**/*.android.ts",
      "apps/mobile/src/**/*.android.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["expo", "expo-*", "expo/*"],
              message:
                "src/ must not import Expo modules (they fail in Vitest).",
            },
          ],
        },
      ],
    },
  },
  prettier,
);
