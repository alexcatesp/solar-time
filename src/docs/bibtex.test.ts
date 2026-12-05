import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatAuthors, parseBibtex } from './bibtex';

describe('BibTeX', () => {
  it('analiza campos con llaves anidadas, comillas y escapes', () => {
    const [e] = parseBibtex(`@article{x2020,
      author = {Fritz, Josef and Vetter, C{\\'e}line},
      title  = {A {Chronobiological} Evaluation},
      journal = "Current Biology", year = 2020, pages = {729--735}
    }`);
    expect(e.key).toBe('x2020');
    expect(e.type).toBe('article');
    expect(e.fields.author).toBe('Fritz, Josef and Vetter, Céline');
    expect(e.fields.title).toBe('A Chronobiological Evaluation');
    expect(e.fields.journal).toBe('Current Biology');
    expect(e.fields.year).toBe('2020');
    expect(e.fields.pages).toBe('729–735');
  });

  it('formatea autores en español', () => {
    expect(formatAuthors('Berson, David M. and Dunn, Felice A. and Takao, Motoharu')).toBe('Berson, D. M., Dunn, F. A. y Takao, M.');
    expect(formatAuthors('Czeisler, Charles A. and others')).toBe('Czeisler, C. A. et al.');
    expect(formatAuthors('{BIPM}')).toBe('{BIPM}');
  });

  it('la bibliografía del proyecto es válida: claves únicas, año y título en cada entrada', () => {
    const entries = parseBibtex(readFileSync('docs/referencias.bib', 'utf-8'));
    expect(entries.length).toBeGreaterThan(30);
    const keys = new Set(entries.map((e) => e.key));
    expect(keys.size).toBe(entries.length);
    for (const e of entries) {
      expect(e.fields.title, e.key).toBeTruthy();
      if (e.key !== 'iana_tz' && e.key !== 'noaa_solcalc') expect(e.fields.year, e.key).toMatch(/^\d{4}$/);
    }
  });
});
