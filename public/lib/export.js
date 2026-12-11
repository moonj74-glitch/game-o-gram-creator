// Builds a standalone HTML file of a finished story that plays offline,
// so a visitor can share it without the server keeping anything.

const PAGE_CSS = 'body{margin:0;padding:1rem;background:#f6f3ff;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}h1{text-align:center;font-size:1rem;color:#5b5675;font-weight:500}';

// JSON that can't close the script tag or open a comment.
export function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// The downloaded file is opened from someone's disk or a chat app, away from
// our server's headers, so it carries its own policy: its own inline script
// and styles only, pictures only as data: URLs, and no network at all (no
// fetches, forms, frames, fonts or outside scripts). That keeps the promise
// that a shared story makes no network requests, even if a story's text were
// ever crafted to try.
export const DOWNLOAD_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-src 'none'"
].join('; ');

export function buildStandaloneHtml(story, playerSource, playerCss) {
  const init = '\nconst story = JSON.parse(document.getElementById("gog-story").textContent);\ncreatePlayer(document.getElementById("gog-root"), story).play();\n';
  const src = playerSource.replace(/^export\s+/gm, '');
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${DOWNLOAD_CSP}">`,
    '<meta name="referrer" content="no-referrer">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(story.title)}</title>`,
    `<style>${PAGE_CSS}\n${playerCss.replace(/<\//g, '<\\/')}</style>`,
    '</head><body>',
    `<h1>A Game O'Gram</h1>`,
    '<div id="gog-root"></div>',
    `<script type="application/json" id="gog-story">${safeJson(story)}</script>`,
    `<script>${(src + init).replace(/<\/script/gi, '<\\/script')}</script>`,
    '</body></html>'
  ].join('\n');
}
