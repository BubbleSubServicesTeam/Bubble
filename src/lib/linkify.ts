const URL_RE = /(https?:\/\/[^\s<>"')\]]+|www\.[^\s<>"')\]]+)/gi;
const TRAILING = /[.,;:!?)]+$/;

export type LinkToken = { type: 'text' | 'link'; value: string; href?: string };

// Split a string into plain-text and auto-linked URL tokens.
export function linkifyTokens(input: string): LinkToken[] {
  const tokens: LinkToken[] = [];
  let last = 0;
  for (const match of input.matchAll(URL_RE)) {
    const idx = match.index ?? 0;
    if (idx > last) tokens.push({ type: 'text', value: input.slice(last, idx) });
    let url = match[0];
    let trailing = '';
    const m = url.match(TRAILING);
    if (m) {
      trailing = m[0];
      url = url.slice(0, url.length - trailing.length);
    }
    tokens.push({ type: 'link', value: url, href: url.startsWith('http') ? url : `https://${url}` });
    if (trailing) tokens.push({ type: 'text', value: trailing });
    last = idx + match[0].length;
  }
  if (last < input.length) tokens.push({ type: 'text', value: input.slice(last) });
  return tokens;
}

export function openSafeUrl(href: string) {
  try {
    const url = new URL(href);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      window.open(url.href, '_blank', 'noopener,noreferrer');
    }
  } catch { /* ignore malformed */ }
}
