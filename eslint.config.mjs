import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import js from '@eslint/js';
import globals from 'globals';

export default defineConfig([
  { ignores: ['bradsease/index/public/js/**'] },
  js.configs.recommended,
  {
    rules: {
      eqeqeq: 'error',
      'no-implicit-coercion': 'error',
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    files: ['bradsease/index/src/**/*.ts'],
    extends: [tseslint.configs.recommended],
    languageOptions: { globals: globals.browser },
    rules: { 'no-console': 'error' },
  },
  {
    files: ['tests/**/*.mjs', 'eslint.config.mjs', 'bradsease/build.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]);
