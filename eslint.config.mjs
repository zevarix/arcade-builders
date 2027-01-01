// Keep the existing ESM ESLint bootstrap independent of the TypeScript application build.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default defineConfig(
  globalIgnores([
    'vendor/**',
    '.build/**',
    '_site/**',
    '.theme-source/**',
    'handbook/dist/**',
    'handbook/.astro/**',
    'playwright-report/**',
    'test-results/**',
    'release-candidate/**',
  ]),
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.mts', 'tests/**/*.test.ts', 'handbook/astro.config.ts', 'handbook/src/**/*.ts'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.typecheck.json', './tsconfig.tools.json', './handbook/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  prettier,
);
