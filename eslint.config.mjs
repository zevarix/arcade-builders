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
  ]),
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['app.mjs'],
    languageOptions: { globals: globals.browser },
  },
  {
    // Playwright's evaluate callbacks execute in a browser, not Node.
    files: ['**/*.test.mjs', 'scripts/test-handbook.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['**/*.mts'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.typecheck.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Starlight has a separate generated content project. Its own build
    // validates framework integration; lint the handwritten config syntax.
    files: ['handbook/src/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended, tseslint.configs.stylistic],
  },
  prettier,
);
