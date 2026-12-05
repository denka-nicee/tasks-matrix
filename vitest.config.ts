import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'jsdom',
		globals: true,
		include: ['tests/**/*.test.ts'],
	},
	resolve: {
		alias: {
			// Абсолютный путь, иначе относительный алиас не резолвится для
			// значимого импорта `obsidian` (только `import type` выкидывается
			// esbuild до резолвинга, поэтому ранее проблема не проявлялась).
			obsidian: new URL('./tests/mocks/obsidian.ts', import.meta.url).pathname,
		},
	},
});
