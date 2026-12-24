import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en.js';
import { ru } from '../../src/i18n/ru.js';
import { resolveLocale, setLocale, t } from '../../src/i18n/index.js';
import type { I18nKey } from '../../src/i18n/index.js';
import { fileURLToPath } from 'node:url';
import * as fs from 'node:fs';
import * as path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(__dirname, '..', '..', 'src');
const RU_TS = path.join(SRC_DIR, 'i18n', 'ru.ts');
// Guide content is generated user documentation, not UI strings; it carries
// both locales in one template file.
const GUIDE_TS = path.join(SRC_DIR, 'commands', 'open-guide.ts');
const CYRILLIC = /[а-яёА-ЯЁ]/;

describe('i18n — completeness (§7.11)', () => {
	it('ru has exactly the same keys as en (no missing or extra keys)', () => {
		expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
	});

	it('every ru value is a non-empty string', () => {
		for (const [key, value] of Object.entries(ru)) {
			expect(typeof value).toBe('string');
			expect(value.trim().length).toBeGreaterThan(0);
		}
	});
});

describe('i18n — t() substitution (§7.11)', () => {
	it('translates a plain key for the active locale', () => {
		setLocale('en');
		expect(t('view.title')).toBe('Auto Eisenhower Matrix');
		setLocale('ru');
		expect(t('view.title')).toBe('Автоматическая матрица Эйзенхауэра');
		setLocale('en');
	});

	it('substitutes the {name} placeholder', () => {
		setLocale('en');
		expect(t('notice.conflict', { name: 'Note.md' })).toBe(
			'File "Note.md" changed externally; changes discarded.',
		);
		setLocale('ru');
		expect(t('notice.conflict', { name: 'Заметка.md' })).toBe(
			'Файл "Заметка.md" изменён извне; изменения отменены.',
		);
		setLocale('en');
	});

	it('falls back to the key itself when the key is missing', () => {
		expect(t('__missing__' as unknown as I18nKey)).toBe('__missing__');
	});
});

describe('i18n — resolveLocale (§7.11, §5.14 п. 5)', () => {
	it('язык берётся из Obsidian: ru* → ru, остальное → en', () => {
		expect(resolveLocale(() => 'ru-RU')).toBe('ru');
		expect(resolveLocale(() => 'ru')).toBe('ru');
		expect(resolveLocale(() => 'en-US')).toBe('en');
		expect(resolveLocale(() => 'fr-FR')).toBe('en');
	});

	it('подписи веса словаря с заглавной буквы', () => {
		setLocale('en');
		expect(t('settings.dictionary.weight')).toBe('Weight');
		expect(t('settings.dictionary.value')).toBe('Value');
		setLocale('ru');
		expect(t('settings.dictionary.weight')).toBe('Вес');
		expect(t('settings.dictionary.value')).toBe('Значение');
		setLocale('en');
	});
});

describe('i18n — no Cyrillic in sources outside ru dictionary (§7.11)', () => {
	function collectTsFiles(dir: string): string[] {
		const files: string[] = [];
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				files.push(...collectTsFiles(full));
			} else if (entry.name.endsWith('.ts')) {
				files.push(full);
			}
		}
		return files;
	}

	function stripComments(content: string): string {
		return content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
	}

	it('no Cyrillic characters in src sources except src/i18n/ru.ts', () => {
		const files = collectTsFiles(SRC_DIR);
		for (const file of files) {
			if (file === RU_TS || file === GUIDE_TS) continue;
			const content = fs.readFileSync(file, 'utf8');
			expect(stripComments(content)).not.toMatch(CYRILLIC);
		}
	});
});
