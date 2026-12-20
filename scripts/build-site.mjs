// Genera site/index.html a partir de docs/documento-maestro.md (fuente única del texto).
// Ejecutar: node scripts/build-site.mjs
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const SOURCE = new URL("docs/documento-maestro.md", ROOT);
const TARGET = new URL("site/index.html", ROOT);
const SITE_NAME = "PayMex-Venture-Capital";
const VENTURE_ID = "21";

// Ajustes de copy para la página pública: sin nombres de inversionistas reales.
// Cada texto debe aparecer exactamente una vez en la fuente; si no, el build falla.
const COPY_EDITS = [
  ["la tesis de venta institucional al estilo Ben Horowitz diseñada para impresionar a Y Combinator, fondos de Venture Capital",
    "la tesis de venta institucional diseñada para aceleradoras, fondos de Venture Capital"],
  ["## Parte III: La Tesis de Ben Horowitz para Y Combinator, Fondos de EE. UU./China y Hedge Funds en México",
    "## Parte III: Tesis Institucional para Aceleradoras, Fondos de EE. UU./China y Hedge Funds en México"],
  ["Escucha esto como lo diríamos en la mesa de socios de Andreessen Horowitz o frente al comité de Y Combinator:",
    "Escucha esto como lo diríamos frente a un comité de inversión:"],
  ["Un fondo en Silicon Valley / Nueva York (YC, Sequoia, a16z, QED) y un fondo",
    "Un fondo en Silicon Valley / Nueva York y un fondo"],
];

// Etiquetas de veracidad por sección (el texto del documento no se altera).
const BADGES = {
  "1. Lo que ya tienes corriendo y comprobado en tu hardware (Producción Real)": ["ok", "Pruebas locales reportadas por el equipo"],
  "2. Lo que podemos hacer si seguimos iterando (Frontera Institucional Máxima)": ["warn", "Frontera · no construido"],
  "Parte II: Cómo Usamos lo Más Avanzado de Rust en las 33 Startups": ["warn", "Arquitectura objetivo · diseño"],
  "3. ¿Cuánto Valemos Ante un Fondo de Inversión Estadounidense y Chino?": ["warn", "Proyección ilustrativa · no es valuación"],
  "4. Cómo Hace Dinero el Fondo de Inversión / Venture Capital con Nosotros": ["warn", "Proyección ilustrativa · no es garantía de rendimiento"],
};

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text) {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((p) => {
    if (p.startsWith("`") && p.endsWith("`") && p.length > 1) return `<code>${escapeHtml(p.slice(1, -1))}</code>`;
    return escapeHtml(p).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }).join("");
}

function slugify(text) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}

function applyCopyEdits(md) {
  return COPY_EDITS.reduce((acc, [from, to]) => {
    const count = acc.split(from).length - 1;
    if (count !== 1) throw new Error(`Ajuste de copy no aplicable (${count} coincidencias): ${from.slice(0, 60)}…`);
    return acc.replace(from, to);
  }, md);
}

/** Convierte el subconjunto de markdown del documento maestro a HTML. */
function renderMarkdown(md) {
  const lines = md.split("\n");
  const out = [];
  const toc = [];
  let title = "";
  let para = [];
  let list = null; // { type: "ul" | "ol", items: [{ n, html, sub: [] }] }

  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((it) => {
      const sub = it.sub.length ? `<ul>${it.sub.map((s) => `<li>${s}</li>`).join("")}</ul>` : "";
      const value = list.type === "ol" ? ` value="${it.n}"` : "";
      return `<li${value}>${it.html}${sub}</li>`;
    }).join("");
    out.push(`<${list.type}>${items}</${list.type}>`);
    list = null;
  };
  const flushAll = () => { flushPara(); flushList(); };

  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^(#{1,3}) (.+)$/))) {
      flushAll();
      const level = m[1].length;
      const text = m[2];
      if (level === 1) { title = text; continue; }
      const id = slugify(text);
      const badge = BADGES[text];
      const badgeHtml = badge ? ` <span class="badge ${badge[0]}">${escapeHtml(badge[1])}</span>` : "";
      out.push(`<h${level} id="${id}">${inline(text)}${badgeHtml}</h${level}>`);
      if (level === 2) toc.push({ id, text });
    } else if (line === "---") {
      flushAll();
      out.push("<hr>");
    } else if ((m = line.match(/^ {2,}- (.+)$/)) && list) {
      list.items[list.items.length - 1].sub.push(inline(m[1]));
    } else if ((m = line.match(/^- (.+)$/))) {
      flushPara();
      if (!list || list.type !== "ul") { flushList(); list = { type: "ul", items: [] }; }
      list.items.push({ html: inline(m[1]), sub: [] });
    } else if ((m = line.match(/^(\d+)\. (.+)$/))) {
      flushPara();
      if (!list || list.type !== "ol") { flushList(); list = { type: "ol", items: [] }; }
      list.items.push({ n: Number(m[1]), html: inline(m[2]), sub: [] });
    } else if (line.trim() === "") {
      flushPara();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushAll();
  return { title, body: out.join("\n"), toc };
}

function page({ title, body, toc }) {
  const nav = toc.map((t) => `<a href="#${t.id}">${escapeHtml(t.text.replace(/:.*$/, ""))}</a>`).join("");
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${SITE_NAME}</title>
  <meta name="description" content="${escapeHtml(title)}: infraestructura en Rust, 33 unidades de negocio y tesis institucional del corredor México–China.">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:">
  <link rel="icon" type="image/png" href="/favicon.png">
  <script src="/n4/venture-n4.js" defer></script>
  <style>
    :root{--bg:#07080d;--panel:#0e1018;--line:#1f2333;--txt:#e7e9f1;--mut:#9aa1b5;--acc:#2dd4bf;--warn:#fbbf24}
    *{box-sizing:border-box}html{scroll-behavior:smooth}
    body{margin:0;background:var(--bg);color:var(--txt);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;padding:12px 20px;background:rgba(7,8,13,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
    .top img{height:34px;width:auto;display:block}
    .top .name{font-weight:800;letter-spacing:.04em}
    .top nav{margin-left:auto;display:flex;gap:4px;flex-wrap:wrap}
    .top nav a{color:var(--mut);text-decoration:none;font-size:13px;padding:6px 10px;border-radius:8px}
    .top nav a:hover{color:#fff;background:var(--panel)}
    .hero{display:grid;grid-template-columns:auto 1fr;gap:36px;align-items:center;max-width:1100px;margin:0 auto;padding:64px 24px 40px}
    .hero img{height:180px;width:auto}
    .hero h1{margin:0 0 12px;font-size:clamp(30px,5vw,52px);line-height:1.1}
    .hero p{margin:0;color:var(--mut);max-width:62ch}
    venture-n4{display:block;min-height:100svh;background:#07080d}
    main{max-width:880px;margin:0 auto;padding:48px 24px 80px}
    main h2{font-size:28px;line-height:1.25;margin:56px 0 16px;padding-top:12px;scroll-margin-top:72px}
    main h3{font-size:20px;margin:36px 0 12px;color:#fff;scroll-margin-top:72px}
    main p,main li{color:#d4d7e2}
    main strong{color:#fff}
    main ol,main ul{padding-left:1.4em}main li{margin:8px 0}main li ul{margin-top:6px}
    main code{font:14px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--panel);border:1px solid var(--line);padding:1px 6px;border-radius:6px;color:var(--acc)}
    hr{border:0;border-top:1px solid var(--line);margin:48px 0}
    .badge{display:inline-block;vertical-align:middle;margin-left:8px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:3px 8px;border-radius:999px;border:1px solid}
    .badge.ok{color:var(--acc);border-color:rgba(45,212,191,.4)}
    .badge.warn{color:var(--warn);border-color:rgba(251,191,36,.4)}
    .legal{max-width:880px;margin:0 auto;padding:24px;color:var(--mut);font-size:13px;border-top:1px solid var(--line)}
    .legal img{height:22px;width:auto;vertical-align:middle;margin-right:8px}
    @media (max-width:720px){.hero{grid-template-columns:1fr;padding-top:36px}.hero img{height:110px}.top nav{display:none}}
  </style>
</head>
<body>
  <header class="top">
    <img src="/brand/paymex-btc-simbolo-blanco.png" alt="PAYMEX BTC" width="962" height="1296">
    <span class="name">${SITE_NAME}</span>
    <nav aria-label="Secciones">${nav}</nav>
  </header>
  <section class="hero">
    <img src="/brand/paymex-btc-simbolo-blanco.png" alt="" width="962" height="1296">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <p>Infraestructura en Rust anclada al silicio, 33 unidades de negocio para el corredor México–China y la tesis institucional para fondos de Venture Capital y de cobertura.</p>
    </div>
  </section>
  <venture-n4 venture="${VENTURE_ID}"></venture-n4>
  <main>
${body}
  </main>
  <footer class="legal">
    <p><img src="/brand/paymex-btc-simbolo-blanco.png" alt="" width="962" height="1296">Las valuaciones, múltiplos, retornos, ahorros y métricas de la Parte III son proyecciones ilustrativas, no resultados realizados ni garantías. Las unidades de la Parte II describen arquitectura objetivo. Este sitio no es una oferta de valores. La demo usa datos sintéticos.</p>
  </footer>
</body>
</html>
`;
}

const md = applyCopyEdits(readFileSync(SOURCE, "utf8"));
writeFileSync(TARGET, page(renderMarkdown(md)));
console.log(`site/index.html generado (${SITE_NAME}, venture ${VENTURE_ID})`);
