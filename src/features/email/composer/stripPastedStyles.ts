const THEME_BOUND_PROPERTY = /^(color|font-family|font-size|background(-.*)?)$/;

export function stripPastedStyles(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of Array.from(doc.body.querySelectorAll<HTMLElement>("[style]"))) {
    const themeBound = Array.from(el.style).filter((prop) => THEME_BOUND_PROPERTY.test(prop));
    for (const prop of themeBound) el.style.removeProperty(prop);
    if (el.style.length === 0) el.removeAttribute("style");
  }
  return doc.body.innerHTML;
}
