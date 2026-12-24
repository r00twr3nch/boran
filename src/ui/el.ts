export type El = HTMLElement;
/** Öğe kurar: etiket, sınıf, içerik */
export const h = (tag: string, cls = '', html = ''): El => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
export const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
