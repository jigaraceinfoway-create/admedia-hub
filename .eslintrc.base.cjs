/** Shared ESLint rules for every TypeScript package in the workspace. */
module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: { project: false, sourceType: 'module', ecmaVersion: 2023 },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { node: true, es2023: true },
  ignorePatterns: ['dist', 'node_modules', '*.cjs', '*.config.ts'],
  rules: {
    // AGENTS.md §1.4: no `any`, no @ts-ignore, no debug output left behind.
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/ban-ts-comment': 'error',
    'no-console': ['error', { allow: ['warn', 'error'] }],
    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        // Permits the destructure-to-omit idiom: `const { secret: _s, ...rest } = obj`
        ignoreRestSiblings: true,
      },
    ],
  },
};
