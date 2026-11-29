// Poster templates: dense infographic style (soft gradient background, white cards with pastel borders,
// numbered badges, bold labels, a highlighted word in the title, author photo top-left).
// Types: grid | compare | table | map | dashboard | skills | flow | stat | split | stack | ticket   (item.card.type)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esc, rich } from './esc.mjs';
import { DATA_DIR } from './paths.mjs';

// t.fonts.google = ['Family:wght@500;700', ...] replaces the default family list (see FONT_PAIRINGS)
const fonts = (t) => {
  const fam = t.fonts?.google
    ? t.fonts.google.map((g) => `family=${g.replace(/ /g, '+')}`).join('&')
    : `family=Inter:wght@${t.inter || '400;500;600;700;800'}&family=Plus+Jakarta+Sans:wght@600;700;800${t.fontExtra || ''}`;
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?${fam}&display=swap" rel="stylesheet">`;
};

const MONO = "'JetBrains Mono', Consolas, 'Cascadia Mono', monospace";
const SANS = "Inter, 'Segoe UI', system-ui, sans-serif";
const HEAD = "'Plus Jakarta Sans', Inter, sans-serif";

// Per-theme font settings, emitted as CSS variables; every rule falls back to the original value, so a theme
// without `fonts` (or a key left out) renders exactly as before. Switch pairing: THEMES.console.fonts = FONT_PAIRINGS.A
//   head/body/mono/role/foot: font stacks (mono = labels, tags, numbers; role = header role text; foot = footer)
//   headWeight/headTracking: h1; bigTracking: stat number; labelWeight/labelTracking/labelCase: mono-style labels
//   roleTracking, footSize, inlineLabelSize (**bold** labels), bodyWeight/bodySize/bodyLine: body copy
//   google: Google Fonts specs to load; families: names verified as loaded before a screenshot
export const FONT_VARS = { head: 'fh', body: 'fb', mono: 'fm', role: 'fr', foot: 'ff', headWeight: 'hw', headTracking: 'ht', bigTracking: 'bt', labelWeight: 'lw', labelTracking: 'lt', roleTracking: 'rt', footSize: 'ffs', inlineLabelSize: 'ls', bodyWeight: 'bw', bodySize: 'bs', bodyLine: 'blh', labelCase: 'lc' };
const fontVars = (f) => (f ? `:root { ${Object.entries(FONT_VARS).filter(([k]) => f[k] != null).map(([k, v]) => `--${v}:${f[k]};`).join(' ')} }` : '');

export const CONSOLE_FONTS = { // current default: Jakarta heads, Inter body, JetBrains Mono labels
  head: HEAD, body: SANS, mono: MONO, role: MONO, foot: MONO,
  google: ['Inter:wght@400;500;600;700;800', 'Plus Jakarta Sans:wght@600;700;800', 'JetBrains Mono:wght@500;700'],
  families: ['Inter', 'Plus Jakarta Sans', 'JetBrains Mono'],
};
const PLEX = "'IBM Plex Sans', Inter, sans-serif", PLEXM = "'IBM Plex Mono', Consolas, monospace";
const GEIST = "'Geist', Inter, sans-serif", GEISTM = "'Geist Mono', 'JetBrains Mono', Consolas, monospace";
const common = { bodySize: '26px', bodyLine: '1.4', labelCase: 'uppercase', bigTracking: '-0.03em', roleTracking: '0', footSize: '22px' };
export const FONT_PAIRINGS = {
  A: { ...common, head: SANS, body: SANS, mono: SANS, role: SANS, foot: SANS, headWeight: 800, headTracking: '-0.01em', labelWeight: 700, labelTracking: '0.06em', inlineLabelSize: '1em', bodyWeight: 400,
    google: ['Inter:wght@400;500;600;700;800'], families: ['Inter'] },
  B: { ...common, head: HEAD, body: HEAD, mono: HEAD, role: HEAD, foot: HEAD, headWeight: 800, headTracking: '0', labelWeight: 700, labelTracking: '0.06em', inlineLabelSize: '1em', bodyWeight: 500,
    google: ['Plus Jakarta Sans:wght@400;500;600;700;800'], families: ['Plus Jakarta Sans'] },
  C: { ...common, head: PLEX, body: PLEX, mono: PLEXM, role: PLEXM, foot: PLEX, headWeight: 700, headTracking: '0', labelWeight: 600, labelTracking: '0.02em', inlineLabelSize: '.9em', bodyWeight: 400,
    google: ['IBM Plex Sans:wght@400;500;600;700', 'IBM Plex Mono:wght@500;600;700'], families: ['IBM Plex Sans', 'IBM Plex Mono'] },
  D: { ...common, head: GEIST, body: GEIST, mono: GEISTM, role: GEISTM, foot: GEIST, headWeight: 800, headTracking: '-0.01em', labelWeight: 600, labelTracking: '0.02em', inlineLabelSize: '.9em', bodyWeight: 400,
    google: ['Geist:wght@400;500;600;700;800', 'Geist Mono:wght@500;600;700'], families: ['Geist', 'Geist Mono'] },
};
const SERIF = "'Source Serif 4', Georgia, 'Times New Roman', serif";

// Themes. mint = the original look (unchanged). Others override colours via fields and layout via `css`.
// console is the default (themeFor); item.theme / item.card.theme select another.
export const THEMES = {
  mint: {
    name: 'mint',
    bg: 'linear-gradient(160deg, #F0FDFA 0%, #E6F6FF 50%, #FFF4EC 100%)',
    blobs: ['#99F6E4', '#BAE6FD', '#FED7AA'], blobOp: 0.5,
    text: '#0F2A3A', textMuted: '#4A5B6A', header: '#0F5F63',
    pill: '#0F766E', pillText: '#FFFFFF',
    label: '#FFEDD5', labelText: '#9A3412',
    cardBg: 'rgba(255,255,255,.94)', shadow: 'rgba(15,95,99,.10)',
    cardInk: '#0F2A3A', cardText: '#1F2937', cardMuted: '#4A5B6A', border: '#99F6E4', avatarBorder: '#fff', numBorder: '#fff',
    codeBg: '#E6F6FF', codeText: 'inherit', h3Filter: 'saturate(1.1) brightness(.85)', tint: true, tagInk: '#1E1B4B', boxLabel: '#CCE7EA', tblHead: '#0F5F63',
    palette: ['#0F9F8F', '#F97066', '#F59E0B', '#7C6CF2', '#0EA5E9', '#E0559A', '#65A30D'],
    cmp: ['#0F9F8F', '#F97066', '#7C6CF2', '#99E6DC', '#FECDC8'],
    sk: { bg: '#fff', border: '#DCE7EA', head: '#0F3D44', headText: '#fff', addHead: '#FCD9A8', rowAlt: '#F7FBFB', text: '#1F2937', add: '#7C2D12', line: '#E5EDEF', chipBg: '#fff', chipBorder: '#D6E2E5', chipText: '#0F2A3A' },
    css: '',
  },
  // playbooks: dark ops console, mono numbers, status chips, cyan highlight
  console: {
    name: 'console',
    bg: '#0B1220',
    blobs: ['#0EA5E9', '#6366F1', '#0EA5E9'], blobOp: 0.16,
    text: '#E6EDF7', textMuted: '#A3B3CC', header: '#E6EDF7',
    pill: '#22D3EE', pillText: '#04222B',
    label: 'rgba(251,191,36,.14)', labelText: '#FBBF24',
    cardBg: '#111B2E', shadow: 'rgba(0,0,0,.35)',
    cardInk: '#E6EDF7', cardText: '#D5DEEC', cardMuted: '#A3B3CC', border: '#24324D', avatarBorder: '#24324D', numBorder: '#0B1220',
    codeBg: '#1B2740', codeText: '#7DD3FC', h3Filter: 'none', tint: true, tagInk: '#E6EDF7', boxLabel: '#2B3B5A', tblHead: '#22D3EE',
    palette: ['#22D3EE', '#34D399', '#FBBF24', '#A78BFA', '#F87171', '#60A5FA', '#F472B6'],
    cmp: ['#34D399', '#F87171', '#A78BFA', '#34D399', '#F87171'],
    sk: { bg: '#111B2E', border: '#24324D', head: '#16233B', headText: '#22D3EE', addHead: '#FBBF24', rowAlt: '#0F1829', text: '#D5DEEC', add: '#FBBF24', line: '#24324D', chipBg: '#EEF3FA', chipBorder: '#EEF3FA', chipText: '#0B1220' },
    fontExtra: '&family=JetBrains+Mono:wght@500;700',
    fonts: FONT_PAIRINGS.A, // chosen 2026-11-29 (Inter only); swap for FONT_PAIRINGS.A|B|C|D to change every console post at once
    css: `
  .hdr .brand { font-family:var(--fr,${MONO}); font-size:21px; letter-spacing:var(--rt,.4px); opacity:1; color:#22D3EE; }
  .who img { box-shadow:none; }
  .card { border:1px solid #24324D; border-radius:14px; box-shadow:none; }
  .box { border:1px solid color-mix(in srgb, var(--c) 45%, transparent); border-radius:10px; color:#D5DEEC; }
  .num { top:-14px; left:-14px; width:auto; min-width:44px; height:34px; padding:0 10px; border-radius:8px; background:#0B1220; color:var(--c); border:1px solid var(--c); font-family:var(--fm,${MONO}); font-size:20px; letter-spacing:.5px; }
  .lbl { font-family:var(--fm,${MONO}); font-size:var(--ls,.86em); border:1px solid rgba(251,191,36,.4); border-radius:6px; }
  .hl { border-radius:10px; font-weight:800; }
  .pill { background:color-mix(in srgb, var(--c) 16%, #0B1220); color:var(--c); border:1px solid var(--c); border-radius:10px; font-family:var(--fm,${MONO}); letter-spacing:.3px; }
  .sect { font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:26px; text-transform:var(--lc,uppercase); letter-spacing:var(--lt,1.5px); }
  .foot { font-family:var(--ff,${MONO}); font-size:var(--ffs,20px); }
  .sk { border-radius:14px; box-shadow:none; }
  .sk-head > div { font-family:var(--fm,${MONO}); }`,
  },
  // tools: white editorial, hairlines, single deep-blue accent, thin numerals
  editorial: {
    name: 'editorial',
    bg: '#FBFBF9',
    blobs: null, blobOp: 0,
    text: '#0B1B33', textMuted: '#4B5A70', header: '#0B1B33',
    pill: '#1D4ED8', pillText: '#FFFFFF',
    label: '#E8EEFC', labelText: '#1E3A8A',
    cardBg: 'transparent', shadow: 'rgba(11,27,51,.06)',
    cardInk: '#0B1B33', cardText: '#1F2937', cardMuted: '#4B5A70', border: '#CBD5E1', avatarBorder: '#fff', numBorder: '#fff',
    codeBg: '#EEF2F8', codeText: 'inherit', h3Filter: 'none', tint: false, tagInk: '#1E3A8A', boxLabel: '#CBD5E1', tblHead: '#1D4ED8',
    palette: ['#1D4ED8'],
    cmp: ['#1D4ED8', '#475569', '#1D4ED8', '#CBD5E1', '#CBD5E1'],
    sk: { bg: '#fff', border: '#D5DCE6', head: '#F1F5F9', headText: '#1E3A8A', addHead: '#1E3A8A', rowAlt: '#F8FAFC', text: '#1F2937', add: '#1E3A8A', line: '#D5DCE6', chipBg: '#fff', chipBorder: '#D5DCE6', chipText: '#0B1B33' },
    inter: '300;400;500;600;700;800',
    css: `
  .hdr { padding-bottom:18px; border-bottom:1px solid #CBD5E1; margin-bottom:34px; }
  .who img { box-shadow:none; border-color:#E2E8F0; }
  .brand { opacity:1; font-weight:600; letter-spacing:.3px; }
  h1 { text-align:left; font-weight:600; letter-spacing:-1px; margin-bottom:14px; }
  .sub { text-align:left; margin-bottom:34px; }
  .hl { background:none; color:#1D4ED8; padding:0; box-shadow:inset 0 -6px 0 #BFD0FA; border-radius:0; }
  .lbl { background:none; color:#1D4ED8; padding:0; border-radius:0; border-bottom:1.5px solid #1D4ED8; }
  .card { background:transparent; border:none; border-top:1.5px solid #0B1B33; border-radius:0; box-shadow:none; padding:16px 4px 6px; }
  .num { position:static !important; width:auto !important; height:auto !important; background:none !important; border:none !important; color:#1D4ED8 !important; font-family:Inter,sans-serif; font-weight:300 !important; font-size:44px !important; line-height:1; margin-bottom:8px; display:block !important; }
  .card h3 { font-weight:700; }
  .sect { justify-content:flex-start; font-size:22px; text-transform:uppercase; letter-spacing:2px; color:#1D4ED8; margin:30px 0 16px; }
  .sect::before { display:none; }
  .sect::after { height:1px; opacity:1; background:#CBD5E1; }
  .pill { background:none; color:var(--c); border-radius:0; border-bottom:2px solid var(--c); padding:10px 4px; text-align:left; }
  .box { background:transparent; border:none; border-bottom:1px solid #D5DCE6; border-radius:0; padding:12px 4px; }
  .sk { border-radius:4px; box-shadow:none; }
  .foot { border-top:1px solid #CBD5E1; }`,
  },
  // career: warm cream, serif, terracotta + olive, soft shadows
  paper: {
    name: 'paper',
    bg: '#F6EEDD',
    blobs: ['#E9C9A6', '#D9DDB0', '#F2D7C4'], blobOp: 0.4,
    text: '#33271E', textMuted: '#65554A', header: '#7A3A20',
    pill: '#B4532F', pillText: '#FFFFFF',
    label: '#EEDFC4', labelText: '#6E3417',
    cardBg: '#FFFBF3', shadow: 'rgba(120,80,40,.16)',
    cardInk: '#33271E', cardText: '#3B2F26', cardMuted: '#65554A', border: '#E6D8BF', avatarBorder: '#FFFBF3', numBorder: '#FFFBF3',
    codeBg: '#EFE3CC', codeText: 'inherit', h3Filter: 'brightness(.9)', tint: true, tagInk: '#33271E', boxLabel: '#E6D8BF', tblHead: '#5C3A28',
    palette: ['#B4532F', '#5F6B2A', '#9A6B1F', '#8C3B3B', '#4F6B5E', '#7B5A3C', '#6B6B2A'],
    cmp: ['#5F6B2A', '#B4532F', '#7B5A3C', '#D3D9A8', '#EBC3B0'],
    sk: { bg: '#FFFBF3', border: '#E6D8BF', head: '#5C3A28', headText: '#FFF6E8', addHead: '#F3C98B', rowAlt: '#FAF1E1', text: '#3B2F26', add: '#8A3A1B', line: '#EADFCB', chipBg: '#fff', chipBorder: '#E0D0B3', chipText: '#3B2F26' },
    fontExtra: '&family=Source+Serif+4:wght@600;700',
    css: `
  h1, .card h3, .sect { font-family:${SERIF}; }
  h1 { font-weight:700; letter-spacing:-.3px; }
  .brand { font-family:${SERIF}; font-style:italic; opacity:1; }
  .card { border-width:1.5px; border-radius:18px; box-shadow:0 10px 26px rgba(120,80,40,.16), 0 1px 3px rgba(120,80,40,.12); }
  .box { border-width:1.5px; border-radius:12px; }
  .hl { border-radius:10px; font-family:${SERIF}; }
  .sk { border-radius:18px; }`,
  },
  // lessons: solid violet block, huge white headline, white cards
  bold: {
    name: 'bold',
    bg: '#4C1D95',
    blobs: ['#7C3AED', '#A855F7', '#7C3AED'], blobOp: 0.35,
    text: '#FFFFFF', textMuted: 'rgba(255,255,255,.9)', header: '#FFFFFF',
    pill: '#FDE047', pillText: '#2E1065',
    label: '#EDE9FE', labelText: '#4C1D95',
    cardBg: '#FFFFFF', shadow: 'rgba(30,10,70,.35)',
    cardInk: '#1E1B4B', cardText: '#1F2937', cardMuted: '#4B5563', border: '#FFFFFF', avatarBorder: '#fff', numBorder: '#fff',
    codeBg: '#EDE9FE', codeText: '#4C1D95', h3Filter: 'none', tint: false, tagInk: '#1E1B4B', boxLabel: '#FFFFFF', tblHead: '#2E1065',
    palette: ['#7C3AED', '#C2410C', '#0F766E', '#BE185D', '#1D4ED8', '#4D7C0F', '#B45309'],
    cmp: ['#7C3AED', '#C2410C', '#0F766E', '#FFFFFF', '#FFFFFF'],
    sk: { bg: '#fff', border: '#fff', head: '#2E1065', headText: '#fff', addHead: '#FDE047', rowAlt: '#F5F3FF', text: '#1F2937', add: '#5B21B6', line: '#E9E5F5', chipBg: '#fff', chipBorder: '#D9D2F0', chipText: '#1E1B4B' },
    css: `
  h1 { font-size:76px; font-weight:800; line-height:1.04; text-align:left; letter-spacing:-2px; margin-bottom:18px; }
  .sub { text-align:left; font-weight:500; }
  .hl { border-radius:12px; padding:0 16px; }
  .brand { opacity:1; }
  .card { border:none; border-radius:24px; }
  .box { border:none; border-radius:16px; }
  .sect { color:#fff; }
  .sect::before, .sect::after { background:#fff; opacity:.5; }
  .pill { border:2px solid #fff; border-radius:16px; }
  .foot { font-weight:600; }`,
  },
};
// kept for older imports
export const THEME = THEMES.mint;
// One house theme for every post (variety comes from the card type). Other themes stay selectable by override.
export const DEFAULT_THEME = 'console';
// item (or card) -> theme. Order: explicit card.theme / item.theme, else console.
export function themeFor(item) {
  const name = item?.card?.theme || item?.theme;
  return THEMES[name] || THEMES[DEFAULT_THEME];
}
export const PALETTE = THEMES.mint.palette;
const color = (i, t = THEMES.mint) => t.palette[i % t.palette.length];
const th = (ctx) => ctx?.theme || THEMES.mint;

let avatarCache;
function avatar() {
  if (avatarCache !== undefined) return avatarCache;
  const p = join(DATA_DIR, 'avatar.jpg');
  avatarCache = existsSync(p) ? `data:image/jpeg;base64,${readFileSync(p).toString('base64')}` : '';
  return avatarCache;
}

// "The [[Roadmap]] to X" -> highlighted pill around Roadmap
export function title(t) {
  return esc(t).replace(/\[\[(.+?)\]\]/g, '<span class="hl">$1</span>');
}
// **Label:** value -> bold label with soft green highlight, like the reference "Perfect for:" tags
export function label(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b class="lbl">$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function posterShell(inner, { cfg, size = '4x5', brand = '', theme }) {
  const a = cfg.author;
  const t = theme || THEMES.mint;
  const h = size === '1x1' ? 1080 : size === 'tall' ? 1350 : 1246; // 1246 ≈ 800x923 like the reference
  const av = avatar();
  const blobs = t.blobs ? `<div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>` : '';
  return `<!doctype html><html><head><meta charset="utf-8">${fonts(t)}<style>
  ${fontVars(t.fonts)}
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:1080px; height:${h}px; }
  body { position:relative; overflow:hidden; color:${t.text}; font-family: var(--fb, ${SANS}); font-weight:var(--bw,400);
         background: ${t.bg}; padding:44px 48px 40px; display:flex; flex-direction:column; }
  .blob { position:absolute; border-radius:50%; filter:blur(70px); opacity:${t.blobOp}; z-index:0; }
  .b1 { width:520px; height:520px; background:${t.blobs?.[0]}; top:-160px; left:-120px; }
  .b2 { width:460px; height:460px; background:${t.blobs?.[2]}; bottom:-140px; right:-120px; }
  .b3 { width:380px; height:380px; background:${t.blobs?.[1]}; top:40%; right:-160px; }
  .z { position:relative; z-index:1; }
  .hdr { display:flex; justify-content:space-between; align-items:center; margin-bottom:26px; }
  .who { display:flex; align-items:center; gap:14px; font-size:26px; font-weight:600; color:${t.header}; }
  .who img { width:52px; height:52px; border-radius:50%; object-fit:cover; border:3px solid ${t.avatarBorder}; box-shadow:0 2px 8px ${t.shadow}; }
  .who .ph { width:52px; height:52px; border-radius:50%; background:${t.pill}; }
  .brand { font-size:24px; font-weight:700; color:${t.header}; opacity:.85; }
  h1 { font-family:var(--fh, ${HEAD}); font-weight:var(--hw,700); font-size:62px; line-height:1.15; text-align:center; letter-spacing:var(--ht,-0.5px); color:${t.text}; margin-bottom:10px; }
  .sub { text-align:center; font-size:30px; color:${t.textMuted}; margin:0 0 28px; line-height:1.35; }
  .hl { background:${t.pill}; color:${t.pillText}; border-radius:14px; padding:0 18px; box-decoration-break:clone; -webkit-box-decoration-break:clone; }
  .lbl { background:${t.label}; color:${t.labelText}; border-radius:8px; padding:1px 8px; font-weight:700; }
  code { font-family:Consolas,'Cascadia Mono',monospace; background:${t.codeBg}; color:${t.codeText}; padding:1px 8px; border-radius:6px; }
  .card { background:${t.cardBg}; color:${t.cardInk}; border-radius:22px; border:3px solid var(--c, ${t.border}); padding:22px 24px; box-shadow:0 6px 20px ${t.shadow}; position:relative; }
  .num { position:absolute; top:-18px; left:-18px; width:44px; height:44px; border-radius:50%; background:var(--c,${t.pill}); color:#fff; font-weight:800; font-size:24px; display:flex; align-items:center; justify-content:center; border:3px solid ${t.numBorder}; }
  .card h3 { font-family:var(--fh, ${HEAD}); font-size:30px; font-weight:700; color:var(--c,${t.pill}); margin-bottom:10px; filter:${t.h3Filter}; }
  .card p, .card li { font-size:var(--bs,24px); line-height:var(--blh,1.4); color:${t.cardText}; }
  .card ul { list-style:none; display:flex; flex-direction:column; gap:6px; }
  .card li::before { content:'•'; color:var(--c,${t.pill}); font-weight:800; margin-right:10px; }
  .sect { text-align:center; font-family:var(--fh, ${HEAD}); font-weight:700; font-size:30px; color:var(--c,${t.pill}); margin:22px 0 14px; display:flex; align-items:center; gap:18px; }
  .sect::before, .sect::after { content:''; flex:1; height:3px; background:var(--c,${t.pill}); opacity:.45; border-radius:2px; }
  .grid { display:grid; gap:22px 22px; }
  .foot { margin-top:auto; padding-top:22px; text-align:center; font-size:22px; color:${t.textMuted}; }
  .pill { background:var(--c,${t.pill}); color:#fff; border-radius:16px; padding:14px 18px; font-weight:700; font-size:24px; text-align:center; }
  .box { background:${t.cardBg}; color:${t.cardInk}; border:2.5px solid var(--c,${t.border}); border-radius:14px; padding:12px 16px; font-size:var(--bs,22px); line-height:var(--blh,1.35); }
  .emoji { font-size:30px; line-height:1; }${t.css}
</style></head><body data-fonts="${esc((t.fonts?.families || ['Inter', 'Plus Jakarta Sans']).join('|'))}">
  ${blobs}
  <div class="hdr z"><div class="who">${av ? `<img src="${av}">` : '<span class="ph"></span>'}<span>${esc(a.name)}</span></div><div class="brand">${esc(brand || a.title)}</div></div>
  <div class="z" style="display:flex;flex-direction:column;flex:1">${inner}</div>
</body></html>`;
}

// Carousel slide in the poster identity. kinds: cover | step | text | quote | cta
export function posterSlide(s, i, total, ctx) {
  const t = th(ctx);
  const c = color(Math.max(0, i - 1), t);
  const counter = `<div style="position:absolute;right:0;top:0;font-size:24px;font-weight:700;color:${t.header};opacity:.8">${i + 1} / ${total}</div>`;
  const swipe = i === 0 ? `<div class="foot" style="font-weight:700;color:${t.pill}">Swipe →</div>` : i === total - 1 ? '' : `<div class="foot">${i + 1} of ${total} · swipe →</div>`;
  // console decks: slim vertical rail, one dot per slide, so the carousel reads as a timeline
  const rail = t.name === 'console' ? `<div style="display:flex;align-self:center;flex:0 0 26px"><div style="position:relative;display:flex;flex-direction:column;align-items:center;gap:20px;width:26px">
    <div style="position:absolute;left:12px;top:8px;bottom:8px;width:2px;background:${t.border}"></div>
    ${Array.from({ length: total }, (_, k) => k < i ? `<div style="position:relative;width:14px;height:14px;border-radius:50%;background:${t.pill};opacity:.55"></div>` : k === i ? `<div style="position:relative;width:26px;height:26px;border-radius:50%;background:${t.pill};box-shadow:0 0 0 5px rgba(34,211,238,.22)"></div>` : `<div style="position:relative;width:14px;height:14px;border-radius:50%;background:${t.cardBg};border:2px solid ${t.boxLabel}"></div>`).join('')}
  </div></div>` : '';
  const body = (() => {
    switch (s.kind) {
      case 'cover': return `
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:26px">
          ${s.kicker ? `<div class="sect" style="--c:${t.pill};margin:0">${esc(s.kicker)}</div>` : ''}
          <h1 style="font-size:88px;text-align:left;line-height:1.08">${title(s.title)}</h1>
          ${s.body ? `<div class="sub" style="text-align:left;font-size:36px;margin:0">${label(s.body)}</div>` : ''}
          ${s.tags?.length ? `<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:10px">${s.tags.map((tg, k) => `<span class="pill" style="--c:${color(k, t)};font-size:22px;padding:10px 18px">${esc(tg)}</span>`).join('')}</div>` : ''}
        </div>`;
      case 'quote': return `
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:24px">
          <div class="card" style="--c:${c};padding:44px 40px"><div style="font-size:120px;line-height:.6;color:${c};font-family:var(--fh,'Plus Jakarta Sans',sans-serif)">“</div>
          <div style="font-size:50px;font-weight:700;line-height:1.25;margin-top:10px">${label(s.title)}</div>
          ${s.body ? `<p style="margin-top:18px;font-size:28px;color:${t.cardMuted}">${label(s.body)}</p>` : ''}</div>
        </div>`;
      case 'cta': return `
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:26px">
          <h1 style="font-size:72px;text-align:left">${title(s.title || 'Found this useful?')}</h1>
          <div class="sub" style="text-align:left;font-size:34px;margin:0">${label(s.body || `Follow ${ctx.cfg.author.name} for notes on support engineering, troubleshooting and the tools that make support teams faster.`)}</div>
          <div class="card" style="--c:${t.pill === '#FDE047' ? c : t.pill}"><p style="font-size:30px;font-weight:700">${label(s.cta || 'Repost if your support team should read this.')}</p></div>
        </div>`;
      default: return `
        <div style="flex:1;display:flex;gap:${rail ? 54 : 0}px">${rail}
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:26px">
          <div class="card" style="--c:${c};padding:36px 36px 32px">
            ${s.number != null ? `<div class="num" style="width:64px;height:64px;font-size:32px;top:-24px;left:-24px">${esc(String(s.number))}</div>` : ''}
            <h3 style="font-size:52px;line-height:1.12;margin-bottom:18px">${label(s.title)}</h3>
            ${s.body ? `<p style="font-size:32px;line-height:1.45">${label(s.body)}</p>` : ''}
            ${s.bullets?.length ? `<ul style="margin-top:18px;gap:12px">${s.bullets.map((b) => `<li style="font-size:30px">${label(b)}</li>`).join('')}</ul>` : ''}
          </div>
          ${s.note ? `<div class="box" style="--c:${c};font-size:28px;padding:18px 22px">${label(s.note)}</div>` : ''}
        </div></div>`;
    }
  })();
  return posterShell(`<div style="position:relative;display:flex;flex-direction:column;flex:1">${counter}${body}${swipe}</div>`, { ...ctx, size: 'tall', theme: t });
}

export const posters = {
  // sections: [{ title, cards: [{ title, lines: ["**Goal:** ...", "..."], bullets: [] }] }], columns 2..3
  grid: (c, ctx) => {
    const t = th(ctx);
    const cols = c.columns || 3; let n = 0;
    return posterShell(`
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      ${(c.sections || []).map((s, si) => `
        ${s.title ? `<div class="sect" style="--c:${color(si, t)}">${esc(s.title)}</div>` : ''}
        <div class="grid" style="grid-template-columns:repeat(${cols},1fr)">${(s.cards || []).map((k) => `<div class="card" style="--c:${color(si, t)}">${c.numbered === false ? '' : `<div class="num">${++n}</div>`}${k.emoji ? `<div class="emoji">${esc(k.emoji)}</div>` : ''}<h3>${esc(k.title)}</h3>${(k.lines || []).map((l) => `<p>${label(l)}</p>`).join('')}${k.bullets?.length ? `<ul>${k.bullets.map((b) => `<li>${label(b)}</li>`).join('')}</ul>` : ''}</div>`).join('')}</div>`).join('')}
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // left/right labels + rows [{ mid, left, right }]
  compare: (c, ctx) => {
    const t = th(ctx); const [l, r, m, lb, rb] = t.cmp;
    return posterShell(`
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div style="display:grid;grid-template-columns:1fr 300px 1fr;gap:14px 18px;align-items:center;margin-top:8px">
        <div class="pill" style="--c:${l}">${esc(c.leftLabel)}</div><div></div><div class="pill" style="--c:${r}">${esc(c.rightLabel)}</div>
        ${(c.rows || []).map((x) => `<div class="box" style="--c:${lb}">${label(x.left)}</div><div class="pill" style="--c:${m};font-size:22px">${esc(x.mid)}</div><div class="box" style="--c:${rb}">${label(x.right)}</div>`).join('')}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // columns: ["Category", ...], rows: [{ label, emoji?, cells: [...] }]
  table: (c, ctx) => {
    const t = th(ctx);
    const cols = c.columns || []; const w = `220px repeat(${cols.length - 1}, 1fr)`;
    return posterShell(`
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div style="display:grid;grid-template-columns:${w};gap:12px 14px;margin-top:6px">
        ${cols.map((h, i) => `<div class="pill" style="--c:${i === 0 ? t.tblHead : color(i, t)};font-size:26px">${esc(h)}</div>`).join('')}
        ${(c.rows || []).map((r) => `<div class="box" style="--c:${t.boxLabel};font-weight:600">${r.emoji ? `<span class="emoji" style="font-size:24px;margin-right:8px">${esc(r.emoji)}</span>` : ''}${esc(r.label)}</div>${(r.cells || []).map((cell, i) => `<div class="box" style="--c:${color(i + 1, t)}33;${t.tint ? `background:${color(i + 1, t)}14` : ''}">${label(cell)}</div>`).join('')}`).join('')}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // calmer table with tool logos: columns [4 headers], rows [{ label, emoji?, have, add, tools: [{ name, icon? }] }]
  // icon is a Simple Icons slug drawn in its brand colour, or a full URL for logos Simple Icons dropped
  // (Salesforce, Slack, AWS); a tool without one renders as a text chip
  skills: (c, ctx) => {
    const t = th(ctx); const k = t.sk;
    const cols = c.columns || ['Skill area', 'You already do this', 'Add this', 'Tools'];
    const src = (i) => (/^https:\/\//.test(i) ? esc(i) : `https://cdn.simpleicons.org/${encodeURIComponent(i)}`);
    const chip = (tl) => `<span class="tchip">${tl.icon ? `<img src="${src(tl.icon)}" alt="">` : ''}${esc(tl.name)}</span>`;
    return posterShell(`
      <style>
        .sk { background:${k.bg}; border-radius:24px; box-shadow:0 8px 28px ${t.shadow}; border:1px solid ${k.border}; overflow:hidden; }
        .sk-row { display:grid; grid-template-columns:200px 1fr 1fr 1.15fr; align-items:center; }
        .sk-row > div { padding:16px 18px; font-size:22px; line-height:1.35; color:${k.text}; }
        .sk-row + .sk-row { border-top:1px solid ${k.line}; }
        .sk-head { background:${k.head}; }
        .sk-head > div { color:${k.headText}; font-weight:700; font-size:21px; letter-spacing:.3px; text-transform:uppercase; padding:18px; }
        .sk-head > div:nth-child(3) { color:${k.addHead}; }
        .sk-lab { font-weight:700; color:${t.text}; display:flex; align-items:center; gap:10px; }
        .sk-add { color:${k.add}; }
        .sk-row:not(.sk-head):nth-child(odd) { background:${k.rowAlt}; }
        .tchip { display:inline-flex; align-items:center; gap:7px; background:${k.chipBg}; border:1px solid ${k.chipBorder}; border-radius:10px; padding:5px 10px; margin:3px 6px 3px 0; font-size:19px; font-weight:600; color:${k.chipText}; }
        .tchip img { width:22px; height:22px; }
      </style>
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div class="sk">
        <div class="sk-row sk-head">${cols.map((h) => `<div>${esc(h)}</div>`).join('')}</div>
        ${(c.rows || []).map((r) => `<div class="sk-row"><div class="sk-lab">${r.emoji ? `<span class="emoji" style="font-size:24px">${esc(r.emoji)}</span>` : ''}${esc(r.label)}</div><div>${label(r.have)}</div><div class="sk-add">${label(r.add)}</div><div>${(r.tools || []).map(chip).join('')}</div></div>`).join('')}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // vertical progression: levels [{ title, lines[], side: { title, items[] }, emoji }] rendered top = highest when reverse
  map: (c, ctx) => {
    const t = th(ctx);
    return posterShell(`
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div style="display:flex;flex-direction:column;gap:18px">
        ${(c.levels || []).map((l, i) => { const idx = c.reverse ? c.levels.length - i : i + 1; const col = color(c.reverse ? c.levels.length - 1 - i : i, t); return `
        <div style="display:grid;grid-template-columns:1.55fr 1fr;gap:18px;align-items:stretch">
          <div class="card" style="--c:${col}"><div class="num">${idx}</div>${l.emoji ? `<div class="emoji" style="position:absolute;right:18px;top:14px">${esc(l.emoji)}</div>` : ''}<h3>${esc(l.title)}</h3>${(l.lines || []).map((x) => `<p>${label(x)}</p>`).join('')}${l.tag ? `<p style="margin-top:8px"><span class="lbl" style="background:${col}22;color:${t.tagInk}">${esc(l.tag)}</span></p>` : ''}</div>
          ${l.side ? `<div class="card" style="--c:${col}"><p style="font-weight:700;margin-bottom:4px">${esc(l.side.title || '')}</p><ul>${(l.side.items || []).map((x) => `<li>${label(x)}</li>`).join('')}</ul></div>` : '<div></div>'}
        </div>`; }).join('')}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // panels: [{ title, span?: 1|2, items: ["**Label:** text"], color? }]
  dashboard: (c, ctx) => {
    const t = th(ctx);
    return posterShell(`
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div class="grid" style="grid-template-columns:repeat(${c.columns || 3},1fr)">
        ${(c.panels || []).map((p, i) => `<div class="card" style="--c:${p.color || color(i, t)};grid-column:span ${p.span || 1}"><h3>${esc(p.title)}</h3><ul>${(p.items || []).map((x) => `<li>${label(x)}</li>`).join('')}</ul></div>`).join('')}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // decision tree: steps [{ q, yes, no? }] (4 to 6), end?. YES goes right to an action, NO continues down.
  flow: (c, ctx) => {
    const t = th(ctx); const ok = t.cmp[0]; const bad = t.cmp[1]; const line = t.pill;
    const steps = c.steps || [];
    return posterShell(`
      <style>
        .fl-row { display:grid; grid-template-columns:470px 1fr; align-items:stretch; }
        .fl-q { display:flex; align-items:center; gap:16px; background:${t.cardBg}; border:2px solid ${line}; border-radius:16px; padding:16px 20px 16px 16px; font-size:27px; font-weight:700; line-height:1.28; color:${t.cardInk}; }
        .fl-dia { flex:0 0 46px; height:46px; display:flex; align-items:center; justify-content:center; }
        .fl-dia i { display:flex; align-items:center; justify-content:center; width:34px; height:34px; transform:rotate(45deg); border:2px solid ${line}; background:${t.codeBg}; border-radius:6px; }
        .fl-dia b { transform:rotate(-45deg); font-family:var(--fm,${MONO}); font-size:19px; color:${line}; }
        .fl-yes { display:flex; align-items:center; min-width:0; }
        .fl-arrow { position:relative; flex:0 0 96px; height:3px; background:${ok}; }
        .fl-arrow::after { content:''; position:absolute; right:-2px; top:-8px; border-left:14px solid ${ok}; border-top:9.5px solid transparent; border-bottom:9.5px solid transparent; }
        .fl-tag { position:absolute; left:50%; top:-34px; transform:translateX(-50%); font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:20px; letter-spacing:var(--lt,1px); color:${ok}; }
        .fl-act { flex:1; background:color-mix(in srgb, ${ok} 12%, ${t.cardBg}); border:2px solid ${ok}; border-radius:14px; padding:14px 18px; font-size:var(--bs,25px); line-height:var(--blh,1.32); color:${t.cardText}; }
        .fl-down { position:relative; height:58px; width:470px; }
        .fl-down::before { content:''; position:absolute; left:50%; top:0; bottom:10px; width:3px; margin-left:-1.5px; background:${bad}; }
        .fl-down::after { content:''; position:absolute; left:50%; bottom:0; margin-left:-9.5px; border-top:14px solid ${bad}; border-left:9.5px solid transparent; border-right:9.5px solid transparent; }
        .fl-no { position:absolute; left:calc(50% + 18px); top:50%; transform:translateY(-50%); font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:20px; letter-spacing:var(--lt,1px); color:${bad}; white-space:nowrap; }
        .fl-no span { font-family:var(--fb,Inter,sans-serif); font-weight:500; font-size:22px; letter-spacing:0; color:${t.textMuted}; margin-left:10px; }
        .fl-end { background:${line}; color:${t.pillText}; border-radius:16px; padding:18px 24px; font-size:28px; font-weight:800; text-align:center; line-height:1.3; }
      </style>
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div style="display:flex;flex-direction:column;margin-top:4px">
        ${steps.map((s, i) => `
          <div class="fl-row"><div class="fl-q"><div class="fl-dia"><i><b>${i + 1}</b></i></div><div>${label(s.q)}</div></div>
            <div class="fl-yes"><div class="fl-arrow"><span class="fl-tag">YES</span></div><div class="fl-act">${label(s.yes)}</div></div></div>
          ${c.end || i < steps.length - 1 ? `<div class="fl-down"><span class="fl-no">NO${s.no ? `<span>${label(s.no)}</span>` : ''}</span></div>` : ''}`).join('')}
        ${c.end ? `<div class="fl-end">${label(c.end)}</div>` : ''}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // one huge number: big, bigLabel, rows [{ label, text }] (3 to 5), source?
  stat: (c, ctx) => {
    const t = th(ctx);
    return posterShell(`
      <style>
        .st-big { font-family:var(--fh, ${HEAD}); font-weight:800; font-size:${String(c.big || '').length > 6 ? 200 : 250}px; line-height:.95; letter-spacing:var(--bt,-6px); text-align:center; color:${t.pill}; text-shadow:0 0 60px color-mix(in srgb, ${t.pill} 35%, transparent); margin:6px 0 10px; }
        .st-lab { text-align:center; font-size:36px; font-weight:700; line-height:1.25; color:${t.text}; margin:0 30px 34px; }
        .st-row { display:grid; grid-template-columns:240px 1fr; align-items:center; background:${t.cardBg}; border:1px solid ${t.border}; border-radius:14px; overflow:hidden; }
        .st-k { align-self:stretch; display:flex; align-items:center; padding:16px 20px; font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:24px; text-transform:uppercase; letter-spacing:var(--lt,1px); color:var(--c); background:color-mix(in srgb, var(--c) 12%, ${t.cardBg}); border-right:3px solid var(--c); }
        .st-v { padding:16px 22px; font-size:max(27px, var(--bs,0px)); line-height:var(--blh,1.35); color:${t.cardText}; }
        .st-src { margin-top:22px; font-family:var(--ff,${MONO}); font-size:20px; color:${t.textMuted}; text-align:center; }
      </style>
      <h1>${title(c.title)}</h1>
      <div class="st-big">${esc(c.big)}</div>
      <div class="st-lab">${label(c.bigLabel)}</div>
      <div style="display:flex;flex-direction:column;gap:14px">
        ${(c.rows || []).map((r, i) => `<div class="st-row" style="--c:${color(i, t)}"><div class="st-k">${esc(r.label)}</div><div class="st-v">${label(r.text)}</div></div>`).join('')}
      </div>
      ${c.source ? `<div class="st-src">${esc(c.source)}</div>` : ''}
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // before/after: left/right { heading?, lines[] }, takeaways?[]
  split: (c, ctx) => {
    const t = th(ctx); const ok = t.cmp[0]; const bad = t.cmp[1];
    const panel = (side, lab, col, muted) => `
      <div class="sp-p ${muted ? 'sp-bad' : 'sp-ok'}" style="--c:${col}">
        <div class="sp-bar"><span class="sp-dots"><i></i><i></i><i></i></span><span class="sp-tag">${esc(lab)}</span></div>
        <div class="sp-body">
          ${side?.heading ? `<div class="sp-h">${label(side.heading)}</div>` : ''}
          ${(side?.lines || []).map((l) => `<div class="sp-l">${label(l)}</div>`).join('')}
        </div>
      </div>`;
    return posterShell(`
      <style>
        .sp-p { display:flex; flex-direction:column; background:${t.cardBg}; border:2px solid var(--c); border-radius:16px; overflow:hidden; }
        .sp-bad { border-style:dashed; background:color-mix(in srgb, ${bad} 5%, ${t.cardBg}); }
        .sp-ok { background:color-mix(in srgb, ${ok} 9%, ${t.cardBg}); box-shadow:0 0 36px color-mix(in srgb, ${ok} 14%, transparent); }
        .sp-bar { display:flex; align-items:center; justify-content:space-between; padding:12px 16px; background:color-mix(in srgb, var(--c) 14%, ${t.cardBg}); border-bottom:1px solid color-mix(in srgb, var(--c) 40%, transparent); }
        .sp-dots { display:flex; gap:7px; } .sp-dots i { width:11px; height:11px; border-radius:50%; background:var(--c); opacity:.5; }
        .sp-tag { font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:22px; letter-spacing:var(--lt,1.2px); text-transform:uppercase; color:var(--c); border:1.5px solid var(--c); border-radius:8px; padding:3px 12px; }
        .sp-body { padding:20px 20px 22px; display:flex; flex-direction:column; gap:14px; }
        .sp-h { font-family:var(--fh, ${HEAD}); font-size:30px; font-weight:800; line-height:1.2; color:${t.cardInk}; }
        .sp-bad .sp-h { color:${t.cardMuted}; }
        .sp-l { font-size:var(--bs,25px); line-height:var(--blh,1.38); color:${t.cardText}; padding-left:16px; border-left:3px solid color-mix(in srgb, var(--c) 70%, transparent); }
        .sp-bad .sp-l { color:${t.cardMuted}; }
        .sp-take { display:grid; grid-template-columns:repeat(var(--n), 1fr); gap:12px; margin-top:24px; }
        .sp-chip { display:flex; align-items:center; justify-content:center; text-align:center; font-size:var(--bs,25px); font-weight:700; line-height:1.3; padding:14px 18px; border-radius:12px; background:color-mix(in srgb, ${t.pill} 14%, ${t.cardBg}); border:1.5px solid ${t.pill}; color:${t.cardInk}; }
      </style>
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:stretch;margin-top:4px">
        ${panel(c.left, c.leftLabel, bad, true)}${panel(c.right, c.rightLabel, ok, false)}
      </div>
      ${c.takeaways?.length ? `<div class="sp-take" style="--n:${Math.min(3, c.takeaways.length)}">${c.takeaways.map((x) => `<div class="sp-chip">${label(x)}</div>`).join('')}</div>` : ''}
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // layered architecture: layers [{ name, items[] }] (3 to 5) top to bottom, side?{ title, items[] }
  stack: (c, ctx) => {
    const t = th(ctx); const layers = c.layers || [];
    return posterShell(`
      <style>
        .sk2-wrap { display:grid; grid-template-columns:${c.side ? '1fr 250px' : '1fr'}; gap:20px; align-items:stretch; }
        .sk2-layer { display:grid; grid-template-columns:150px 1fr; align-items:center; gap:14px; background:color-mix(in srgb, var(--c) 8%, ${t.cardBg}); border:2px solid var(--c); border-radius:14px; padding:16px 18px; }
        .sk2-name { font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:24px; line-height:1.2; text-transform:uppercase; letter-spacing:.6px; color:var(--c); overflow-wrap:anywhere; }
        .sk2-items { display:flex; flex-wrap:wrap; gap:10px; }
        .sk2-chip { background:#EEF3FA; color:#0B1220; font-size:24px; font-weight:700; border-radius:9px; padding:7px 14px; line-height:1.2; }
        .sk2-arr { position:relative; height:38px; }
        .sk2-arr::before { content:''; position:absolute; left:50%; top:2px; bottom:10px; width:3px; margin-left:-1.5px; background:${t.boxLabel}; }
        .sk2-arr::after { content:''; position:absolute; left:50%; bottom:2px; margin-left:-9.5px; border-top:13px solid ${t.boxLabel}; border-left:9.5px solid transparent; border-right:9.5px solid transparent; }
        .sk2-side { display:flex; flex-direction:column; background:${t.cardBg}; border:2px dashed ${t.textMuted}; border-radius:14px; padding:18px; }
        .sk2-st { font-family:var(--fm,${MONO}); font-weight:var(--lw,700); font-size:24px; text-transform:uppercase; letter-spacing:.6px; color:${t.pill}; margin-bottom:8px; padding-bottom:12px; border-bottom:1px solid ${t.border}; }
        .sk2-i { flex:1; display:flex; align-items:center; font-size:24px; line-height:1.3; color:${t.cardText}; padding:12px 0; border-bottom:1px solid ${t.border}; }
      </style>
      <h1>${title(c.title)}</h1>${c.subtitle ? `<div class="sub">${label(c.subtitle)}</div>` : ''}
      <div class="sk2-wrap">
        <div style="display:flex;flex-direction:column">
          ${layers.map((l, i) => `${i ? '<div class="sk2-arr"></div>' : ''}<div class="sk2-layer" style="--c:${color(i, t)}"><div class="sk2-name">${esc(l.name)}</div><div class="sk2-items">${(l.items || []).map((x) => `<span class="sk2-chip">${esc(x)}</span>`).join('')}</div></div>`).join('')}
        </div>
        ${c.side ? `<div class="sk2-side"><div class="sk2-st">${esc(c.side.title)}</div>${(c.side.items || []).map((x) => `<div class="sk2-i"><span>${label(x)}</span></div>`).join('')}</div>` : ''}
      </div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },

  // annotated support ticket: ticket { id, subject, meta[], body[] with {n} markers }, callouts [{ n, note }]
  ticket: (c, ctx) => {
    const t = th(ctx); const k = c.ticket || {};
    const badge = (n) => `<span class="tk-b" style="--c:${color(Number(n) - 1, t)}">${n}</span>`;
    const withBadges = (s) => label(s).replace(/\{(\d+)\}/g, (_, n) => badge(n));
    return posterShell(`
      <style>
        .tk { background:${t.cardBg}; border:1px solid ${t.border}; border-radius:16px; overflow:hidden; }
        .tk-top { display:flex; align-items:center; gap:14px; padding:14px 22px; background:${t.sk.head}; border-bottom:1px solid ${t.border}; font-family:${MONO}; font-size:24px; font-weight:700; color:${t.pill}; }
        .tk-top .o { margin-left:auto; font-size:20px; color:#FBBF24; border:1.5px solid #FBBF24; border-radius:8px; padding:2px 12px; letter-spacing:1px; }
        .tk-sub { padding:20px 22px 6px; font-family:var(--fh, ${HEAD}); font-size:36px; font-weight:800; line-height:1.2; color:${t.cardInk}; }
        .tk-meta { display:flex; flex-wrap:wrap; gap:10px; padding:10px 22px 4px; }
        .tk-meta span { font-family:${MONO}; font-size:22px; font-weight:700; color:${t.cardText}; background:${t.codeBg}; border-radius:8px; padding:4px 12px; }
        .tk-body { margin:16px 22px 22px; padding:6px 0 6px 18px; border-left:3px solid ${t.pill}; display:flex; flex-direction:column; gap:12px; }
        .tk-l { font-size:26px; line-height:1.5; color:${t.cardText}; }
        .tk-b { display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:50%; background:var(--c); color:#0B1220; font-family:${MONO}; font-weight:700; font-size:21px; margin:0 6px; vertical-align:-3px; }
        .tk-cs { display:flex; flex-direction:column; gap:12px; margin-top:26px; }
        .tk-c { display:grid; grid-template-columns:44px 1fr; align-items:center; gap:16px; background:${t.cardBg}; border:1.5px solid color-mix(in srgb, var(--c) 55%, transparent); border-radius:14px; padding:14px 18px; }
        .tk-c .tk-b { width:44px; height:44px; font-size:25px; margin:0; vertical-align:0; }
        .tk-n { font-size:26px; line-height:1.35; color:${t.cardText}; }
      </style>
      <h1 style="margin-bottom:26px">${title(c.title)}</h1>
      <div class="tk">
        <div class="tk-top"><span>${esc(k.id)}</span><span class="o">OPEN</span></div>
        <div class="tk-sub">${label(k.subject)}</div>
        <div class="tk-meta">${(k.meta || []).map((m) => `<span>${esc(m)}</span>`).join('')}</div>
        <div class="tk-body">${(k.body || []).map((l) => `<div class="tk-l">${withBadges(l)}</div>`).join('')}</div>
      </div>
      <div class="tk-cs">${(c.callouts || []).map((x) => `<div class="tk-c" style="--c:${color(Number(x.n) - 1, t)}"><span class="tk-b">${esc(x.n)}</span><div class="tk-n">${label(x.note)}</div></div>`).join('')}</div>
      ${c.footer ? `<div class="foot">${label(c.footer)}</div>` : ''}
    `, { ...ctx, theme: t });
  },
};
