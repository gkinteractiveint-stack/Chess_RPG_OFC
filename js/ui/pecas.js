/**
 * pecas.js — Peças desenhadas em SVG vetorial (nítidas em qualquer tamanho/tela).
 *
 * Cada peça usa classes em vez de cores fixas:
 *   .pc-corpo   preenchimento com gradiente (brancas = marfim, pretas = ébano)
 *   .pc-detalhe linhas de acabamento
 *   .pc-brilho  reflexo de luz
 *   .pc-olho    olho/narina do cavalo
 * As cores ficam no CSS (estilo.css), então dá para criar temas sem tocar aqui.
 * Os gradientes são definidos UMA vez num <svg> oculto (instalarDefsPecas).
 *
 * Variantes futuras com peças novas: registre o desenho em DESENHOS com o tipo novo;
 * tipos desconhecidos viram um disco com a letra (fallback).
 *
 * Estilos da lojinha: as cores/padrões vêm de variáveis CSS (perfil.js); alguns
 * estilos também desenham enfeites por cima (rosto, capacete...) — enfeites.js.
 */
import { enfeite } from "./enfeites.js";

let estiloAtual = ""; // enfeite do estilo de peças equipado ("" = nenhum; "sprite:pasta" = peças em imagem)

/** perfil.js avisa qual enfeite usar nas próximas peças desenhadas. */
export function definirEstiloPecas(estilo) { estiloAtual = estilo || ""; }

/** O "estilo" de desenho de um item de peças da loja (enfeite ou peças em imagem). */
export function estiloDoItemPecas(item) {
  return item?.sprite ? `sprite:${item.sprite}` : item?.enfeite || "";
}

/**
 * Peças em imagem (skins da loja). As duas cores vão no mesmo <svg> e o CSS mostra
 * a do lado (.brancas/.pretas no pai), como já acontece com as cores das peças.
 * As imagens são quadradas e na mesma escala dentro de cada skin; "meet" encaixa
 * sem esticar e o pé fica sempre na mesma linha (Y máx.).
 */
function svgSprite(tipo, pasta) {
  const img = (cor) => `<image class="pc-sprite pc-sprite-${cor}" href="assets/skins/${pasta}/${cor}${tipo}.webp" x="4" y="4" width="92" height="92" preserveAspectRatio="xMidYMax meet"/>`;
  return `<svg viewBox="0 0 100 100" class="peca-svg peca-sprite sprite-${pasta}" aria-hidden="true">${img("b")}${img("p")}</svg>`;
}

/** Pedestal comum (base + anel), desenhado primeiro, atrás do corpo.
 *  .pc-pe: em estilos com estampa (bandeiras, camuflado) o pé fica liso, na cor do lado. */
const BASE = `
  <path class="pc-corpo pc-pe" d="M23 85 Q23 80 28 80 H72 Q77 80 77 85 V88 Q77 92 73 92 H27 Q23 92 23 88 Z"/>
  <path class="pc-corpo pc-pe" d="M29 78 Q29 74 33 74 H67 Q71 74 71 78 V81 H29 Z"/>
  <path class="pc-detalhe" d="M28 86 H72" opacity=".35"/>`;

const DESENHOS = {
  // Peão: cabeça redonda, gola e corpo em sino.
  p: `${BASE}
    <path class="pc-corpo" d="M34 75 C34 67 40 62 43 57 H57 C60 62 66 67 66 75 Z"/>
    <path class="pc-corpo" d="M36 57 Q36 52 41 52 H59 Q64 52 64 57 Q64 60 60 60 H40 Q36 60 36 57 Z"/>
    <circle class="pc-corpo" cx="50" cy="38" r="13.5"/>
    <ellipse class="pc-brilho" cx="44.5" cy="33" rx="4" ry="5.5" transform="rotate(-25 44.5 33)"/>`,

  // Torre: ameias, parapeito e tijolos.
  r: `${BASE}
    <path class="pc-corpo" d="M34 75 L37 47 H63 L66 75 Z"/>
    <path class="pc-corpo" d="M30 43 V21 H40 V28 H46 V21 H54 V28 H60 V21 H70 V43 Z"/>
    <path class="pc-corpo" d="M29 47 V43 Q29 40 32 40 H68 Q71 40 71 43 V47 Q71 50 68 50 H32 Q29 50 29 47 Z"/>
    <path class="pc-detalhe" d="M38 60 H62 M37 68 H63 M50 50 V60 M44 60 V68 M56 60 V68"/>
    <rect class="pc-brilho" x="33" y="24" width="4" height="15" rx="2"/>`,

  // Cavalo: cabeça de perfil com crina, olho e narina.
  n: `${BASE}
    <path class="pc-corpo" d="M33 76 C33 64 38 58 45 52 C41 53 35 55 30 57 C25 59 20.5 55 23 50 C27 42 33 36 37 30 C39 25 41 20 43 14 L48.5 21.5 C52 20.5 57 20 61 22 C73 27 79.5 42 76.5 58 C75.5 66 71.5 72 68 76 Z"/>
    <path class="pc-detalhe" d="M61.5 27 C68.5 35 71.5 47 69.5 61"/>
    <path class="pc-detalhe" d="M55.5 26 C61.5 34 63.5 44 61.5 56" opacity=".55"/>
    <path class="pc-detalhe" d="M30 57 C34 55 38 53 41 52" opacity=".5"/>
    <circle class="pc-olho" cx="40.5" cy="34.5" r="2.8"/>
    <circle class="pc-olho" cx="27" cy="50.5" r="1.5"/>
    <path class="pc-brilho" d="M40 26 C43 22 47 22 49 24 C45 25 42 28 40 31 Z"/>`,

  // Bispo: mitra com fenda, anel e bolinha no topo.
  b: `${BASE}
    <path class="pc-corpo" d="M36 75 C38 67 42 62 43 58 H57 C58 62 62 67 64 75 Z"/>
    <path class="pc-corpo" d="M50 17 C63.5 27 66.5 40 61.5 50 Q59 54.5 50 54.5 Q41 54.5 38.5 50 C33.5 40 36.5 27 50 17 Z"/>
    <path class="pc-corpo" d="M35.5 58 Q35.5 53 40.5 53 H59.5 Q64.5 53 64.5 58 Q64.5 61 60.5 61 H39.5 Q35.5 61 35.5 58 Z"/>
    <circle class="pc-corpo" cx="50" cy="13.5" r="4.8"/>
    <path class="pc-detalhe" d="M55.5 28.5 L46 41"/>
    <ellipse class="pc-brilho" cx="43.5" cy="36" rx="3" ry="7" transform="rotate(20 43.5 36)"/>`,

  // Dama: coroa de cinco pontas com joias.
  q: `${BASE}
    <path class="pc-corpo" d="M34 75 C37 66 41 58 39.5 48 H60.5 C59 58 63 66 66 75 Z"/>
    <path class="pc-corpo" d="M33 45 L23.5 21.5 L37 33 L41 15.5 L50 31 L59 15.5 L63 33 L76.5 21.5 L67 45 Z"/>
    <path class="pc-corpo" d="M32.5 48 Q32.5 43 37.5 43 H62.5 Q67.5 43 67.5 48 Q67.5 51.5 63.5 51.5 H36.5 Q32.5 51.5 32.5 48 Z"/>
    <circle class="pc-joia" cx="23.5" cy="19.5" r="3.8"/>
    <circle class="pc-joia" cx="41" cy="13.5" r="3.8"/>
    <circle class="pc-joia" cx="59" cy="13.5" r="3.8"/>
    <circle class="pc-joia" cx="76.5" cy="19.5" r="3.8"/>
    <circle class="pc-joia" cx="50" cy="26.5" r="4.4"/>
    <ellipse class="pc-brilho" cx="43" cy="62" rx="2.6" ry="7"/>`,

  // Rei: cruz, coroa de dois lóbulos e faixa.
  k: `${BASE}
    <path class="pc-corpo" d="M34 75 C37 66 41 58 39.5 49 H60.5 C59 58 63 66 66 75 Z"/>
    <path class="pc-corpo" d="M46.5 5 H53.5 V11.5 H60 V18.5 H53.5 V29 H46.5 V18.5 H40 V11.5 H46.5 Z"/>
    <path class="pc-corpo" d="M34 46 C29.5 38 30.5 29 37.5 26.5 C44 24.5 48 29.5 50 34.5 C52 29.5 56 24.5 62.5 26.5 C69.5 29 70.5 38 66 46 Z"/>
    <path class="pc-corpo" d="M32.5 48.5 Q32.5 43.5 37.5 43.5 H62.5 Q67.5 43.5 67.5 48.5 Q67.5 52 63.5 52 H36.5 Q32.5 52 32.5 48.5 Z"/>
    <path class="pc-detalhe" d="M50 35 V43" opacity=".6"/>
    <ellipse class="pc-brilho" cx="38.5" cy="34" rx="2.6" ry="5" transform="rotate(-20 38.5 34)"/>
    <ellipse class="pc-brilho" cx="43" cy="62" rx="2.6" ry="7"/>`,
};

/**
 * Retorna o <svg> de uma peça. tipo: "p","n","b","r","q","k" (ou tipo de variante).
 * @param {string} [estilo]  enfeite a desenhar (padrão: o do estilo equipado)
 */
export function svgPeca(tipo, estilo = estiloAtual) {
  if (estilo?.startsWith("sprite:")) {
    if ("pnbrqk".includes(tipo) && tipo.length === 1) return svgSprite(tipo, estilo.slice(7));
    estilo = ""; // peça de variante sem imagem: desenho vetorial normal
  }
  const desenho = DESENHOS[tipo] ?? `
    <circle class="pc-corpo" cx="50" cy="52" r="32"/>
    <text x="50" y="64" text-anchor="middle" font-size="34" font-weight="700" class="pc-letra">${String(tipo).toUpperCase()}</text>`;
  const extra = estilo ? enfeite(tipo, estilo) : "";
  // --d: atraso aleatório para as peças não piscarem/falarem todas juntas
  const atraso = extra ? ` style="--d:-${(Math.random() * 6).toFixed(2)}s"` : "";
  return `<svg viewBox="0 0 100 100" class="peca-svg${estilo ? ` estilo-${estilo}` : ""}"${atraso} aria-hidden="true">${desenho}${extra}</svg>`;
}

/** Permite que uma variante registre o desenho de uma peça nova. */
export function registrarDesenho(tipo, svgInterno) {
  DESENHOS[tipo] = svgInterno;
}

/** Gradientes compartilhados por todas as peças (injetados uma vez no <body>). */
export function instalarDefsPecas() {
  if (document.getElementById("defs-pecas")) return;
  const div = document.createElement("div");
  div.innerHTML = `
  <svg id="defs-pecas" width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>
      <linearGradient id="g-brancas" x1="0" y1="0" x2="1" y2="0.35">
        <stop offset="0" stop-color="#ffffff"/>
        <stop offset=".45" stop-color="#f6f0e3"/>
        <stop offset="1" stop-color="#c9bda3"/>
      </linearGradient>
      <linearGradient id="g-pretas" x1="0" y1="0" x2="1" y2="0.35">
        <stop offset="0" stop-color="#6a6f82"/>
        <stop offset=".4" stop-color="#33363f"/>
        <stop offset="1" stop-color="#121318"/>
      </linearGradient>
      <radialGradient id="g-joia-brancas" cx=".35" cy=".35" r=".7">
        <stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#ffd166"/><stop offset="1" stop-color="#c98a00"/>
      </radialGradient>
      <radialGradient id="g-joia-pretas" cx=".35" cy=".35" r=".7">
        <stop offset="0" stop-color="#ffd6f0"/><stop offset=".5" stop-color="#e0459b"/><stop offset="1" stop-color="#7a0f4b"/>
      </radialGradient>
    </defs>
  </svg>`;
  document.body.prepend(div.firstElementChild);
}
