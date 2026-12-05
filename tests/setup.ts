/**
 * Vitest setup file. Executed before every test file.
 *
 * - The jsdom environment is enabled in vitest.config.ts, so browser DOM
 *   globals are available in tests.
 * - Imports of `obsidian` are resolved to `tests/mocks/obsidian.ts` via the
 *   vitest alias, so tests never load the real Obsidian runtime.
 */
export {};
