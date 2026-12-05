/** Selector de tema: auto (sistema) → claro → oscuro. Se guarda en localStorage. */
type Theme = 'auto' | 'light' | 'dark';
const LABEL: Record<Theme, string> = { auto: 'Tema: auto', light: 'Tema: claro', dark: 'Tema: oscuro' };

export function initTheme(onChange: () => void): void {
  const btn = document.getElementById('theme-btn');
  let theme = (localStorage.getItem('theme') as Theme | null) ?? 'auto';
  const apply = () => {
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    if (btn) btn.textContent = LABEL[theme];
  };
  apply();
  btn?.addEventListener('click', () => {
    theme = theme === 'auto' ? 'light' : theme === 'light' ? 'dark' : 'auto';
    localStorage.setItem('theme', theme);
    apply();
    onChange();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => theme === 'auto' && onChange());
}
