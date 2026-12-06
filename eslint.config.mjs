import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/**
 * Naming rules: camelCase everywhere in the code. snake_case only exists in the database, and
 * Prisma translates it (@map in schema.prisma); raw SQL aliases its columns to camelCase.
 */
const namingConvention = [
  'error',
  { selector: 'default', format: ['camelCase'] },
  { selector: 'variable', format: ['camelCase', 'UPPER_CASE'] },
  { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
  // UPPER_CASE: constants and environment variables.
  { selector: 'property', format: ['camelCase', 'UPPER_CASE'] },
  // Quoted names are external (HTTP and Kafka headers, SQL aliases).
  { selector: 'property', modifiers: ['requiresQuotes'], format: null },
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
