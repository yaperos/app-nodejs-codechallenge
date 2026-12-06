import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/**
 * Naming rules. Attributes and variables that mirror database columns, event payloads
 * or the cache model use snake_case; the public API contract uses camelCase.
 */
const namingConvention = [
  'error',
  { selector: 'default', format: ['camelCase'] },
  { selector: 'variable', format: ['camelCase', 'snake_case', 'UPPER_CASE'] },
  {
    selector: 'parameter',
    format: ['camelCase', 'snake_case'],
    leadingUnderscore: 'allow',
  },
  { selector: 'property', format: ['camelCase', 'snake_case', 'UPPER_CASE'] },
  { selector: 'property', modifiers: ['requiresQuotes'], format: null },
  { selector: 'parameterProperty', format: ['camelCase', 'snake_case'] },
  { selector: 'typeLike', format: ['PascalCase'] },
  { selector: 'enumMember', format: ['UPPER_CASE'] },
  // PascalCase is allowed for decorator factories (NestJS convention).
  { selector: 'function', format: ['camelCase', 'PascalCase'] },
  { selector: 'import', format: ['camelCase', 'PascalCase'] },
];

export default defineConfig(
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/generated/**', '**/coverage/**'],
  },
  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/naming-convention': namingConvention,
    },
  },
  {
    // Config files outside any tsconfig project: lint them without type information.
    files: ['**/*.js', '**/*.mjs', '**/*.cjs', '**/prisma.config.ts'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier,
);
