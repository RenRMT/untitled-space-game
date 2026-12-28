// Lint rules: `npm run lint`. ESLint's recommended set (undefined names, unused variables, ...)
// plus no shadowing of names from an outer scope, which hid real bugs while game.js was one file.
import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'rpg/src/**/*.js', 'blueshift/src/**/*.js', 'parallax/src/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.browser },
    rules: {
      'no-shadow': ['error', { builtinGlobals: false }],
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
    },
  },
  {
    // src/ is what the games share (and some games' own folders, below): it never reaches into the
    // main game (rpg/).
    files: ['src/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**'], message: 'src/ is shared between the games: it never imports the main game (rpg/).' }] }] },
  },
  {
    // The race (notes/race.md) shares the main game's art, flying and rules (in src/), never what is
    // the main game's own (rpg/).
    files: ['src/race/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/ui/*'], message: 'src/race imports src/core, art, flight and rules only (notes/race.md).' }] }] },
  },
  {
    // The idle game (idle/, src/idle/) is built on the shared layers too: core, art, world and rules,
    // and the game's UI kit (ui/kit.js and what it's built on), never the game's own state or panels.
    files: ['src/idle/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/ui/*', '!**/ui/kit.js', '!**/ui/ui.js', '!**/ui/glyphs.js'], message: 'src/idle imports src/core, art, world, rules and the UI kit only (notes/idle.md).' }] }] },
  },
  {
    // The 4X game (4x/, src/4x/, notes/4x.md) is built on the shared layers too: core, art, world
    // and rules, and the game's UI kit, never the main game's own state, flight or panels.
    files: ['src/4x/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/flight/*', '**/ui/*', '!**/ui/kit.js', '!**/ui/ui.js', '!**/ui/glyphs.js'], message: 'src/4x imports src/core, art, world, rules and the UI kit only (notes/4x.md).' }] }] },
  },
  {
    // Redshift, the sim (sim/, src/sim/, notes/sim.md), is built on the shared layers too: core, art,
    // world and rules, and the game's UI kit, never the main game's own state, flight or panels.
    files: ['src/sim/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/flight/*', '**/ui/*', '!**/ui/kit.js', '!**/ui/ui.js', '!**/ui/glyphs.js'], message: 'src/sim imports src/core, art, world, rules and the UI kit only (notes/sim.md).' }] }] },
  },
  {
    // Perigee (perigee/, src/perigee/, notes/perigee.md) is built on the shared layers too: core, art
    // and rules, and the game's UI kit, never the main game's own state, flight or panels.
    files: ['src/perigee/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/flight/*', '**/world/*', '**/ui/*', '!**/ui/kit.js', '!**/ui/ui.js', '!**/ui/glyphs.js'], message: 'src/perigee imports src/core, art, rules and the UI kit only (notes/perigee.md).' }] }] },
  },
  {
    // Blueshift (blueshift/, its code in blueshift/src/) is built on the shared layers too: core, art
    // and rules, and the game's UI kit, never the main game's own state, flight or panels.
    files: ['blueshift/src/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/flight/*', '**/world/*', '**/ui/*', '!**/ui/kit.js', '!**/ui/ui.js', '!**/ui/glyphs.js'], message: 'blueshift imports src/core, art, rules and the UI kit only (blueshift/README.md).' }] }] },
  },
  {
    // Parallax (parallax/, its code in parallax/src/) is built on the shared layers too: core, art, world
    // and rules, and the game's UI kit, never the main game's own state, flight or panels.
    files: ['parallax/src/**/*.js'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['**/rpg/**', '**/flight/*', '**/ui/*', '!**/ui/kit.js', '!**/ui/ui.js', '!**/ui/glyphs.js'], message: 'parallax imports src/core, art, world, rules and the UI kit only (parallax/README.md).' }] }] },
  },
  {
    // The service workers (the site root's, the main game's, the race's, the idle game's, Redshift's, Perigee's, Blueshift's, Parallax's): a worker's
    // globals, not a page's.
    files: ['sw.js', 'rpg/sw.js', 'race/sw.js', 'idle/sw.js', 'sim/sw.js', 'perigee/sw.js', 'blueshift/sw.js', 'parallax/sw.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: globals.serviceworker },
  },
  {
    files: ['tests/**/*.js', 'tools/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] },
  },
];
