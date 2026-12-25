import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'test-results/**', '.agents/**', '.atlas/**'] },
  js.configs.recommended,
  {
    files: ['*.js', 'login/**/*.js', 'register/**/*.js', 'beranda/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.mjs', '*.cjs', 'server/**/*.{js,mjs,cjs}', 'tests/**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: [
      'tests/m3-evidence.spec.cjs',
      'tests/m4-wp12.spec.cjs',
      'tests/m4-wp13.spec.cjs',
      'tests/m4-wp13-live.spec.cjs',
      'tests/m5-wp19.spec.cjs',
    ],
    languageOptions: { globals: globals.browser },
  },
];
