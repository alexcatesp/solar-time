/**
 * Página «Fundamentos»: renderiza los documentos Markdown de docs/fundamentos y
 * la bibliografía de docs/referencias.bib (fuente única).
 */
import './styles.css';
import { Marked } from 'marked';
import bibSrc from '../docs/referencias.bib?raw';
import { formatAuthors, parseBibtex, type BibEntry } from './docs/bibtex';
import { initTheme } from './ui/theme';

const docs = import.meta.glob('../docs/fundamentos/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

interface Heading {
  depth: number;
  text: string;
  id: string;
}

function renderDoc(id: string, md: string): { html: string; headings: Heading[] } {
  const headings: Heading[] = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const plain = text.replace(/<[^>]+>/g, '');
        const hid = depth === 1 ? id : `${id}--${slugify(plain)}`;
        if (depth <= 2) headings.push({ depth, text: plain, id: hid });
        return `<h${depth} id="${hid}">${text}</h${depth}>`;
      },
      table(token) {
        const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join('');
        const body = token.rows
          .map((r) => `<tr>${r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join('')}</tr>`)
          .join('');
        return `<div class="table-scroll"><table class="data docs-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
      },
      code({ text }) {
        return `<div class="formula">${esc(text)}</div>`;
      },
      link({ href, tokens }) {
        const text = this.parser.parseInline(tokens);
        // Enlaces entre documentos del repositorio → anclas de esta página.
        const local = /^(?:\.\/)?(\d{2}-[\w-]+)\.md(?:#(.*))?$/.exec(href);
        if (local) return `<a href="#${local[1]}">${text}</a>`;
        if (/referencias\.bib$/.test(href)) return `<a href="#bibliografia">${text}</a>`;
        const ext = /^https?:/.test(href);
        return `<a href="${esc(href)}"${ext ? ' rel="noopener" target="_blank"' : ''}>${text}</a>`;
      },
    },
  });
  // Las URL sueltas de las listas de referencias se convierten en enlaces (gfm autolink).
  const html = marked.parse(md, { async: false }) as string;
  return { html, headings };
}

function renderBibliography(entries: BibEntry[]): string {
  const sortKey = (e: BibEntry) => `${(e.fields.author ?? e.fields.title ?? '').toLowerCase()} ${e.fields.year ?? ''}`;
  const items = [...entries]
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'es'))
    .map((e) => {
      const f = e.fields;
      const authors = formatAuthors(f.author);
      const venue = f.journal
        ? `<i>${esc(f.journal)}</i>${f.volume ? `, ${esc(f.volume)}` : ''}${f.number ? `(${esc(f.number)})` : ''}${f.pages ? `, ${esc(f.pages)}` : ''}`
        : [f.publisher, f.howpublished, f.edition ? `${f.edition}.ª ed` : ''].filter(Boolean).map((x) => esc(x!)).join('. ');
      const link = f.doi
        ? ` <a href="https://doi.org/${esc(f.doi)}" rel="noopener" target="_blank">doi:${esc(f.doi)}</a>`
        : f.url
          ? ` <a href="${esc(f.url)}" rel="noopener" target="_blank">${esc(f.url.replace(/^https?:\/\//, ''))}</a>`
          : '';
      const pending = /verificar/i.test(f.note ?? '') ? ` <span class="pending">pendiente de verificar: ${esc(f.note!.replace(/^verificar\s*/i, '') || 'datos')}</span>` : f.note ? ` ${esc(f.note)}.` : '';
      return `<li id="ref-${esc(e.key)}">${authors ? `${esc(authors)} ` : ''}(${esc(f.year ?? 's. f.')}). ${esc(f.title ?? '')}.${venue ? ` ${venue}.` : ''}${link}${pending} <code class="bibkey">${esc(e.key)}</code></li>`;
    });
  return `<section id="bibliografia"><h1>Bibliografía</h1>
    <p class="muted">${entries.length} entradas, generadas desde <code>docs/referencias.bib</code>. La clave de cada una sirve para citarla en nuevos documentos.</p>
    <ol class="refs bib">${items.join('')}</ol></section>`;
}

function main() {
  const host = document.getElementById('docs')!;
  const toc = document.getElementById('docs-toc')!;
  const files = Object.keys(docs).sort();
  const parts: string[] = [];
  const tocItems: string[] = [];
  for (const path of files) {
    const id = path.split('/').pop()!.replace(/\.md$/, '');
    const { html, headings } = renderDoc(id, docs[path]);
    parts.push(`<article class="doc" id="art-${id}">${html}</article>`);
    const h1 = headings.find((h) => h.depth === 1);
    const subs = headings.filter((h) => h.depth === 2 && !/^Referencias$/i.test(h.text));
    tocItems.push(
      `<li><a href="#${id}">${esc(h1?.text ?? id)}</a>${subs.length ? `<ul>${subs.map((h) => `<li><a href="#${h.id}">${esc(h.text)}</a></li>`).join('')}</ul>` : ''}</li>`,
    );
  }
  const bib = parseBibtex(bibSrc);
  parts.push(renderBibliography(bib));
  tocItems.push('<li><a href="#bibliografia">Bibliografía</a></li>');
  host.innerHTML = parts.join('');
  toc.innerHTML = `<div class="toc-title">Contenido</div><ol>${tocItems.join('')}</ol>`;

  // Resalta en el índice el documento visible.
  const links = new Map<string, HTMLAnchorElement>();
  toc.querySelectorAll<HTMLAnchorElement>(':scope > ol > li > a').forEach((a) => links.set(a.hash.slice(1), a));
  const obs = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const id = e.target.id.replace(/^art-/, '');
        links.forEach((a, k) => a.toggleAttribute('aria-current', k === id));
      }
    },
    { rootMargin: '-20% 0px -70% 0px' },
  );
  host.querySelectorAll('article.doc, #bibliografia').forEach((a) => obs.observe(a));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

initTheme(() => {});
main();
