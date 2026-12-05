import { en } from './en.js';
import { ru } from './ru.js';
import type { I18nKey } from './en.js';

export { en, ru };
export type { I18nKey };

export type Locale = 'en' | 'ru';

const dictionaries: Record<Locale, Record<string, string>> = { en, ru };

let currentLocale: Locale = 'en';

/**
 * Resolves the UI language.
 * `ru*` (and any string starting with "ru", case-insensitive) → ru, otherwise en.
 * An explicit `en`/`ru` setting overrides the detected language.
 */
export function resolveLocale(
	getLanguage: () => string,
	setting: 'auto' | 'en' | 'ru',
): Locale {
	if (setting === 'en') return 'en';
	if (setting === 'ru') return 'ru';
	return getLanguage().toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

/**
 * Sets the active locale used by `t()`. Called once at startup and whenever
 * `settings.locale` changes (§7.11).
 */
export function setLocale(locale: Locale): void {
	currentLocale = locale;
}

/** Returns the active locale. Defaults to `en`. */
export function getLocale(): Locale {
	return currentLocale;
}

/**
 * Translates a key. Keys are typed from `en.ts` (§7.11). `{name}` placeholders
 * are substituted from `params`. Missing key falls back to the key itself.
 */
export function t(key: I18nKey, params?: Record<string, string>): string {
	const dict = dictionaries[currentLocale];
	let message = dict[key] ?? key;
	if (params) {
		for (const [name, value] of Object.entries(params)) {
			const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			message = message.replace(new RegExp(`\\{${escaped}\\}`, 'g'), value);
		}
	}
	return message;
}
