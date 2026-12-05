/** Analizador mínimo de BibTeX: entradas @tipo{clave, campo = {valor} | "valor" | número, ...}. */
export interface BibEntry {
  type: string;
  key: string;
  fields: Record<string, string>;
}

export function parseBibtex(src: string): BibEntry[] {
  const out: BibEntry[] = [];
  let i = 0;
  while ((i = src.indexOf('@', i)) !== -1) {
    // Ignora '@' dentro de comentarios de línea (%).
    const lineStart = src.lastIndexOf('\n', i) + 1;
    if (src.slice(lineStart, i).includes('%')) {
      i++;
      continue;
    }
    const open = src.indexOf('{', i);
    if (open === -1) break;
    const type = src.slice(i + 1, open).trim().toLowerCase();
    let depth = 1, j = open + 1;
    while (j < src.length && depth > 0) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
      j++;
    }
    const body = src.slice(open + 1, j - 1);
    const comma = body.indexOf(',');
    const key = body.slice(0, comma).trim();
    out.push({ type, key, fields: parseFields(body.slice(comma + 1)) });
    i = j;
  }
  return out;
}

function parseFields(s: string): Record<string, string> {
  const f: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    const eq = s.indexOf('=', i);
    if (eq === -1) break;
    const name = s.slice(i, eq).replace(/[,\s]/g, '').toLowerCase();
    let j = eq + 1;
    while (/\s/.test(s[j] ?? '')) j++;
    let value = '';
    if (s[j] === '{') {
      let depth = 1, k = j + 1;
      while (k < s.length && depth > 0) {
        if (s[k] === '{') depth++;
        else if (s[k] === '}') depth--;
        k++;
      }
      value = s.slice(j + 1, k - 1);
      i = k;
    } else if (s[j] === '"') {
      const k = s.indexOf('"', j + 1);
      value = s.slice(j + 1, k);
      i = k + 1;
    } else {
      const m = /^[^,]*/.exec(s.slice(j))![0];
      value = m.trim();
      i = j + m.length;
    }
    if (name) f[name] = clean(value);
    const next = s.indexOf(',', i);
    i = next === -1 ? s.length : next + 1;
  }
  return f;
}

/** Quita llaves de protección y traduce los escapes LaTeX más habituales. */
function clean(v: string): string {
  return v
    .replace(/\\'\{?([aeiouAEIOU])\}?/g, (_m, c: string) => ({ a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú' })[c] ?? c)
    .replace(/\\'\{\\i\}/g, 'í')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/--/g, '–')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Autores BibTeX («Apellido, Nombre and ...») → «Apellido, N., Apellido, N. y Apellido, N.». */
export function formatAuthors(a: string | undefined): string {
  if (!a) return '';
  const names = a.split(/\s+and\s+/).map((n) => {
    if (n === 'others') return 'et al.';
    const [last, first] = n.includes(',') ? n.split(',').map((x) => x.trim()) : [n, ''];
    const initials = first
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((p) => (p.endsWith('.') ? p : `${p[0]}.`))
      .join(' ');
    return initials ? `${last}, ${initials}` : last;
  });
  if (names.at(-1) === 'et al.') return `${names.slice(0, -1).join(', ')} et al.`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0];
}
