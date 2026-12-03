/**
 * cenas.js — Cenários das arenas da lojinha: silhuetas na linha do horizonte
 * (castelo, prédios, palmeiras...) e partículas leves (pétalas, chuva, confete).
 *
 *   cenaHtml(id) → HTML para colocar dentro da arena (batalha) ou da miniatura da loja
 *
 * As silhuetas são SVG (viewBox 400×100, presas no horizonte); as partículas
 * animam só transform/opacidade. A linha do horizonte vem da variável CSS
 * --horizonte (a batalha e a miniatura definem a sua).
 */

/** Números "aleatórios" fixos: a cena fica igual toda vez. */
const sorteio = (i, semente) => {
  const x = Math.sin(i * 12.9898 + semente * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function particulas(classe, n, semente, extra = () => "") {
  let h = "";
  for (let i = 0; i < n; i++) {
    const r = (k) => sorteio(i + k * 31, semente);
    h += `<i class="${classe}" style="--x:${(r(1) * 100).toFixed(1)}%;--y:${(r(2) * 100).toFixed(1)}%;--d:${(4 + r(3) * 6).toFixed(2)}s;--a:-${(r(4) * 10).toFixed(2)}s;--s:${(0.6 + r(5) * 0.8).toFixed(2)}${extra(i, r)}"></i>`;
  }
  return h;
}

const silhueta = (corpo, classe = "") =>
  `<svg class="cena-silhueta ${classe}" viewBox="0 0 400 100" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${corpo}</svg>`;

/* ------------------------------------------------------------ cenas */

function selva() {
  const palmeira = (x, h, giro) => `
    <g transform="translate(${x} 100) rotate(${giro})">
      <path d="M-3 0 Q${-6} ${-h / 2} 2 ${-h}" stroke="#0a150c" stroke-width="5" fill="none"/>
      <g transform="translate(2 ${-h})" fill="#0b1a0e">
        <path d="M0 0 Q-18 -8 -34 4 Q-18 -2 0 2Z"/><path d="M0 0 Q18 -9 34 3 Q18 -1 0 2Z"/>
        <path d="M0 0 Q-10 -18 -26 -16 Q-12 -10 0 1Z"/><path d="M0 0 Q12 -18 28 -14 Q12 -9 0 1Z"/><path d="M0 0 Q2 -16 -4 -26 Q6 -14 1 1Z"/>
      </g>
    </g>`;
  return silhueta(`
      <path fill="#132a17" opacity=".75" d="M0 70 Q20 52 44 64 Q70 44 100 60 Q130 46 160 62 Q196 44 230 60 Q262 48 296 62 Q330 46 360 60 Q384 52 400 64 V100 H0Z"/>
      ${palmeira(30, 70, -6)}${palmeira(96, 52, 8)}${palmeira(300, 64, -10)}${palmeira(372, 78, 5)}
      <path fill="#0a150c" d="M0 84 Q30 74 60 86 Q100 72 140 86 Q180 76 220 88 Q262 74 300 86 Q350 74 400 86 V100 H0Z"/>`)
    + `<div class="cena-nevoa"></div><div class="cena-nevoa n2"></div>`
    + particulas("cena-vagalume", 10, 1);
}

function castelo() {
  const ameias = (x, y, w) => Array.from({ length: Math.floor(w / 8) }, (_, i) => `<rect x="${x + i * 8}" y="${y - 5}" width="5" height="6"/>`).join("");
  return silhueta(`
      <path fill="#1d1730" opacity=".8" d="M0 78 Q60 64 120 76 Q200 62 280 76 Q340 66 400 76 V100 H0Z"/>
      <g fill="#100c1c">
        <rect x="150" y="48" width="100" height="52"/>${ameias(150, 48, 104)}
        <rect x="128" y="26" width="28" height="74"/>${ameias(128, 26, 32)}
        <rect x="244" y="26" width="28" height="74"/>${ameias(244, 26, 32)}
        <rect x="188" y="14" width="24" height="40"/><path d="M184 14 L200 -4 L216 14Z"/>
        <path d="M128 26 L142 10 L156 26Z"/><path d="M244 26 L258 10 L272 26Z"/>
        <path d="M60 100 V70 H90 V100Z"/>${ameias(60, 70, 32)}<path d="M330 100 V66 H356 V100Z"/>${ameias(330, 66, 28)}
      </g>
      <path d="M186 100 V82 Q200 68 214 82 V100Z" fill="#05040a"/>
      <g class="cena-janelas" fill="#ffcf6b"><rect x="137" y="44" width="6" height="9" rx="3"/><rect x="253" y="44" width="6" height="9" rx="3"/><rect x="197" y="24" width="6" height="9" rx="3"/><rect x="170" y="62" width="5" height="8" rx="2.5"/><rect x="225" y="62" width="5" height="8" rx="2.5"/></g>
      <g class="cena-flamulas"><path class="cena-flamula" d="M142 10 V-6 L158 -2 L142 2" fill="#d42a3a" stroke="#100c1c" stroke-width="1.5"/><path class="cena-flamula" d="M258 10 V-6 L274 -2 L258 2" fill="#2f6fe0" stroke="#100c1c" stroke-width="1.5"/><path class="cena-flamula" d="M200 -4 V-20 L216 -16 L200 -12" fill="#ffd166" stroke="#100c1c" stroke-width="1.5"/></g>`)
    + particulas("cena-brasa", 8, 2);
}

function cidade() {
  let predios = "", janelas = "";
  let x = 0, i = 0;
  while (x < 400) {
    const w = 22 + Math.round(sorteio(i, 3) * 26), h = 30 + Math.round(sorteio(i, 4) * 56);
    predios += `<rect x="${x}" y="${100 - h}" width="${w}" height="${h}"/>`;
    for (let jy = 100 - h + 6; jy < 94; jy += 9) for (let jx = x + 4; jx < x + w - 5; jx += 7)
      if (sorteio(jx * 7 + jy, 5) > 0.62) janelas += `<rect x="${jx}" y="${jy}" width="3.4" height="4.6"/>`;
    x += w + 2; i++;
  }
  return silhueta(`<g fill="#0b0b0d">${predios}</g><g class="cena-janelas" fill="#ffd98a" opacity=".85">${janelas}</g>
      <path d="M318 100 V60 M318 60 Q326 56 332 60" stroke="#050505" stroke-width="2.5" fill="none"/><circle cx="332" cy="62" r="2.6" fill="#ffe7a8"/>`)
    + `<div class="cena-chuva"></div>`;
}

function estadio() {
  const cores = ["#009c3b", "#ffdf00", "#74acdf", "#da291c", "#ffffff", "#0055a4", "#ffce00", "#bc002d", "#046a38", "#ef4135"];
  let flamulas = "";
  for (let k = 0; k < 22; k++) {
    const x = k * 19 + 2, y = 6 + Math.sin(k / 21 * Math.PI) * 12;
    flamulas += `<path d="M${x} ${y} L${x + 14} ${y + 1} L${x + 7} ${y + 15}Z" fill="${cores[k % cores.length]}"/>`;
  }
  return silhueta(`
      <defs><pattern id="cena-torcida" width="6" height="5" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.3" fill="#ff5c7a"/><circle cx="4.5" cy="3.5" r="1.3" fill="#ffd166"/><circle cx="4.5" cy="1" r="1" fill="#7fd3ff"/></pattern></defs>
      <path fill="#0b1630" d="M0 40 Q200 20 400 40 V100 H0Z"/>
      <path fill="url(#cena-torcida)" opacity=".75" d="M0 46 Q200 27 400 46 V86 Q200 70 0 86Z"/>
      <path fill="#081022" d="M0 86 Q200 70 400 86 V100 H0Z"/>
      <path d="M22 100 V10 M378 100 V10" stroke="#081022" stroke-width="4"/>
      <rect x="10" y="2" width="24" height="10" rx="2" fill="#fffbe0"/><rect x="366" y="2" width="24" height="10" rx="2" fill="#fffbe0"/>`)
    + `<svg class="cena-bandeirolas" viewBox="0 0 420 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q210 30 420 6" stroke="#fff" stroke-opacity=".6" fill="none"/>${flamulas}</svg>`
    + `<div class="cena-refletor esq"></div><div class="cena-refletor dir"></div>`
    + particulas("cena-confete", 12, 6, (i) => `;--c:${cores[i % cores.length]}`);
}

function sakura() {
  const arvore = (x, s) => `
    <g transform="translate(${x} 100) scale(${s})">
      <path d="M0 0 Q-4 -20 2 -38 M1 -26 Q12 -34 20 -40 M0 -30 Q-12 -36 -18 -46" stroke="#3a1a2e" stroke-width="5" fill="none" stroke-linecap="round"/>
      <g fill="#ffb3d6"><circle cx="-18" cy="-50" r="14"/><circle cx="2" cy="-56" r="18"/><circle cx="22" cy="-46" r="14"/><circle cx="-6" cy="-40" r="12"/><circle cx="12" cy="-36" r="10"/></g>
      <g fill="#ff8fc0" opacity=".7"><circle cx="-10" cy="-46" r="7"/><circle cx="14" cy="-52" r="8"/></g>
    </g>`;
  return silhueta(`
      <path fill="#5a2a6e" opacity=".55" d="M0 74 Q80 56 160 70 Q240 56 320 70 Q370 62 400 70 V100 H0Z"/>
      ${arvore(40, 1)}${arvore(345, 1.15)}${arvore(150, 0.6)}
      <path fill="#3a1a3e" d="M0 90 Q100 82 200 90 Q300 82 400 90 V100 H0Z"/>`)
    + particulas("cena-petala", 12, 7)
    + particulas("cena-brilho", 5, 8);
}

function bizarro() {
  return `<div class="cena-raios"></div>`
    + silhueta(`
      <path fill="#14001f" d="M0 100 V62 L18 40 L30 58 L46 22 L60 54 L74 44 L90 70 L110 50 L130 84 L200 78 L270 84 L290 46 L306 62 L322 18 L338 50 L352 36 L370 60 L386 42 L400 56 V100Z"/>`)
    + `<div class="cena-gogo"><b>ゴ</b><b>ゴ</b><b>ゴ</b><b>ゴ</b></div>`
    + `<div class="cena-gogo dir"><b>ゴ</b><b>ゴ</b><b>ゴ</b></div>`;
}

function doces() {
  const pirulito = (x, h, cor) => `<g transform="translate(${x} 100)"><path d="M0 0 V${-h}" stroke="#fff" stroke-width="2.5"/><circle cy="${-h - 8}" r="9" fill="${cor}" stroke="#fff" stroke-width="2"/><path d="M0 ${-h - 8} m-5 0 a5 5 0 1 1 5 5 a3 3 0 1 1 -3 -3" stroke="#fff" stroke-width="1.6" fill="none"/></g>`;
  const nuvem = (cls) => `<div class="cena-nuvem ${cls}"><i class="olho"></i><i class="olho d"></i><i class="sorriso"></i></div>`;
  return silhueta(`
      <path fill="#f9a8cf" d="M0 78 Q50 56 100 72 Q150 54 200 70 Q260 52 320 70 Q366 58 400 70 V100 H0Z"/>
      ${pirulito(60, 30, "#ff7eb6")}${pirulito(132, 20, "#7ad3ff")}${pirulito(286, 34, "#ffd166")}${pirulito(352, 22, "#9be37a")}
      <path fill="#ffd1e6" d="M0 88 Q60 78 120 88 Q200 76 280 88 Q340 80 400 88 V100 H0Z"/>`)
    + nuvem("a") + nuvem("b") + nuvem("c")
    + particulas("cena-bolha", 8, 9);
}

function base() {
  const saco = (x, y) => `<rect x="${x}" y="${y}" width="13" height="6" rx="3"/>`;
  let sacos = "";
  for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) sacos += saco(150 + k * 12 + (r % 2) * 6, 94 - r * 5);
  return silhueta(`
      <path fill="#1d2416" opacity=".8" d="M0 76 Q100 64 200 74 Q300 62 400 74 V100 H0Z"/>
      <g fill="#141a0e">
        <path d="M30 100 L62 64 L94 100Z"/><path d="M80 100 L104 74 L128 100Z"/>
        <path d="M300 100 V40 M340 100 V40 M300 100 L340 60 M340 100 L300 60" stroke="#141a0e" stroke-width="3"/>
        <rect x="292" y="28" width="56" height="14"/><path d="M288 28 L320 16 L352 28Z"/>
      </g>
      <g fill="#3a4426" stroke="#141a0e" stroke-width=".8">${sacos}</g>`)
    + `<div class="cena-holofote"></div><div class="cena-holofote h2"></div>`;
}

const CENAS = { selva, castelo, cidade, estadio, sakura, bizarro, doces, base };
const cache = {};

/** HTML do cenário de uma arena ("" se a arena não tem cenário). */
export function cenaHtml(id) {
  if (!id || !CENAS[id]) return "";
  cache[id] ||= `<div class="cena cena-${id}" aria-hidden="true">${CENAS[id]()}</div>`;
  return cache[id];
}
