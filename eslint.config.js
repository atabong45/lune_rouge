import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'client/public/sw.js', 'tools/icons.py', 'android/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { window: 'readonly', document: 'readonly', navigator: 'readonly', location: 'readonly', history: 'readonly', localStorage: 'readonly', matchMedia: 'readonly', fetch: 'readonly', WebSocket: 'readonly', requestAnimationFrame: 'readonly', setTimeout: 'readonly', setInterval: 'readonly', clearTimeout: 'readonly', clearInterval: 'readonly', queueMicrotask: 'readonly', console: 'readonly', process: 'readonly', Buffer: 'readonly', screen: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', performance: 'readonly', structuredClone: 'readonly', HTMLElement: 'readonly', HTMLInputElement: 'readonly', HTMLButtonElement: 'readonly', Event: 'readonly', Navigator: 'readonly', NodeJS: 'readonly' } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  },
  // IA des bots : tout hasard passe par core/ai/rng.ts (flux par bot), pour que les parties soient rejouables
  { files: ['core/ai/**/*.ts'],
    rules: { 'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Utiliser le flux du bot (core/ai/streams.ts) : les parties doivent rester reproductibles.' }] } },
  // modules hérités de la V1 : JavaScript porté, vérifié par les tests plutôt que par le typage
  // (core/powers.ts, les pouvoirs des rôles, suit le même style car il travaille sur les mêmes objets que rules.ts)
  { files: ['core/data.ts', 'core/effects.ts', 'core/world.ts', 'core/rules.ts', 'core/powers.ts', 'core/inv.ts', 'client/src/audio.ts', 'client/src/fx.ts', 'client/src/models.ts', 'client/src/render.ts', 'client/src/play.ts', 'client/src/ui.ts', 'client/src/main.ts'],
    rules: { '@typescript-eslint/ban-ts-comment': 'off', '@typescript-eslint/no-explicit-any': 'off', '@typescript-eslint/no-unused-vars': 'off', 'no-unused-vars': 'off', 'no-undef': 'off', 'no-redeclare': 'off', 'no-empty': 'off', 'no-prototype-builtins': 'off', 'no-control-regex': 'off', 'no-fallthrough': 'off', 'no-cond-assign': 'off', 'no-constant-condition': 'off', 'prefer-const': 'off', 'no-var': 'off', '@typescript-eslint/no-unused-expressions': 'off' } }
);
