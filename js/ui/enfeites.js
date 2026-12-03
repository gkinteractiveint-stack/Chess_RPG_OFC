/**
 * enfeites.js — Camada extra desenhada POR CIMA das peças em alguns estilos
 * da lojinha: rostinhos animados, olhos de anime com brilhos, capacete
 * medieval, capacete de soldado, chapéu de máfia, letras "ゴゴゴ"...
 *
 *   enfeite(tipo, estilo) → SVG interno (mesmo viewBox 0..100 das peças)
 *
 * As cores ficam no CSS (classes .enf-*), separadas por lado (.brancas/.pretas),
 * e as animações também (só transform/opacidade, com pausas longas).
 */

/* Pontos de apoio de cada peça (no viewBox 0..100):
   rosto  [x, y, escala]           onde desenhar olhos e boca
   peito  [x, y, escala]           gravata, escudo
   topo   [x, y, escala, giro°]    chapéu/capacete (a aba fica em y=0 local) — só onde há "cabeça" */
const ROSTO = { p: [50, 39, 0.98], r: [50, 61, 1.08], b: [50, 42, 0.8], q: [50, 61, 1.08], k: [50, 62, 1.08] };
const PEITO = { p: [50, 66, 0.7], r: [50, 61, 0.9], n: [61, 64, 0.8], b: [50, 67, 0.72], q: [50, 61, 0.9], k: [50, 61, 0.9] };
const TOPO = { p: [50, 31, 1, 0], n: [53, 25, 0.82, 14] };

const pos = ([x, y, s = 1, g = 0]) => `translate(${x} ${y})${g ? ` rotate(${g})` : ""} scale(${s})`;

/* ------------------------------------------------------------ peças soltas */

/** Rostinho fofo: olhos que piscam e boca que "fala". */
function rostinho(tipo) {
  if (tipo === "n") {
    // cavalo de perfil: um olho grande e a boca no focinho
    return `<g class="enf-rosto">
      <g transform="translate(41 34)"><g class="enf-olhos"><ellipse class="enf-olho" rx="3.6" ry="4.4"/><circle class="enf-luz" cx="1" cy="-1.6" r="1.3"/></g></g>
      <ellipse class="enf-bochecha" cx="36" cy="44" rx="3" ry="1.8"/>
      <g transform="translate(29 53.5) rotate(-18)"><path class="enf-boca" d="M-3.4 0 Q0 0 3.4 0 Q3 5 0 5 Q-3 5 -3.4 0 Z"/></g>
    </g>`;
  }
  return `<g class="enf-rosto" transform="${pos(ROSTO[tipo])}">
    <g class="enf-olhos">
      <ellipse class="enf-olho" cx="-5.5" cy="-1.5" rx="2.5" ry="3.3"/><ellipse class="enf-olho" cx="5.5" cy="-1.5" rx="2.5" ry="3.3"/>
      <circle class="enf-luz" cx="-4.6" cy="-2.8" r="1"/><circle class="enf-luz" cx="6.4" cy="-2.8" r="1"/>
    </g>
    <ellipse class="enf-bochecha" cx="-9.5" cy="3" rx="2.7" ry="1.6"/><ellipse class="enf-bochecha" cx="9.5" cy="3" rx="2.7" ry="1.6"/>
    <path class="enf-boca" d="M-3.6 3 Q0 3.6 3.6 3 Q3.2 8.4 0 8.4 Q-3.2 8.4 -3.6 3 Z"/>
  </g>`;
}

/** Olhos grandes de anime (com dois pontos de luz) e boquinha "w". */
function olhosAnime(tipo) {
  const olho = (x) => `
    <ellipse class="enf-anime-olho" cx="${x}" cy="-1" rx="3.1" ry="4.4"/>
    <ellipse class="enf-anime-iris" cx="${x}" cy="0" rx="2.2" ry="3"/>
    <circle class="enf-luz" cx="${x + 1}" cy="-2.6" r="1.25"/><circle class="enf-luz" cx="${x - 1}" cy="1.4" r=".6"/>`;
  const rosto = tipo === "n"
    ? `<g transform="translate(41 34) scale(.9)">${olho(0)}</g><g class="enf-blush" transform="translate(35 44)"><path d="M-3 0 l1.5 -2 M0 0 l1.5 -2 M3 0 l1.5 -2"/></g>`
    : `<g transform="${pos(ROSTO[tipo])}">${olho(-5.6)}${olho(5.6)}
        <path class="enf-anime-boca" d="M-2.4 4.4 Q-1.2 6 0 4.6 Q1.2 6 2.4 4.4"/>
        <g class="enf-blush"><path d="M-11 2.6 l1.4 -1.8 M-8.6 2.6 l1.4 -1.8 M8 2.6 l1.4 -1.8 M10.4 2.6 l1.4 -1.8"/></g></g>`;
  return `<g class="enf-anime">${rosto}</g>`;
}

/** Faíscas de anime piscando em volta da peça. */
const ESTRELA = "M0 -6 C.7 -1.3 1.3 -.7 6 0 C1.3 .7 .7 1.3 0 6 C-.7 1.3 -1.3 .7 -6 0 C-1.3 -.7 -.7 -1.3 0 -6 Z";
/* Desempenho: cada faísca é uma animação dentro do SVG (o navegador redesenha
   a peça a cada quadro). Rei e dama ganham três; torre, bispo e cavalo, uma;
   peão nenhuma. Assim o tabuleiro cheio tem ~24 em vez de ~100. */
const QTD_FAISCAS = { k: 3, q: 3, r: 1, b: 1, n: 1 };
function faiscas(tipo) {
  const n = QTD_FAISCAS[tipo] ?? 0;
  if (!n) return "";
  return `<g class="enf-faiscas">
    <g transform="translate(22 30) scale(.9)"><path class="enf-faisca" d="${ESTRELA}"/></g>${n > 1 ? `
    <g transform="translate(79 22) scale(.65)"><path class="enf-faisca f2" d="${ESTRELA}"/></g>
    <g transform="translate(80 58) scale(.5)"><path class="enf-faisca f3" d="${ESTRELA}"/></g>` : ""}
  </g>`;
}

/** "ゴゴゴ" subindo + hachuras de mangá. */
function bizarro(tipo) {
  // mesma ideia das faíscas: só as peças grandes têm as letras animadas
  const n = QTD_FAISCAS[tipo] ?? 0;
  return `<g class="enf-bizarro">
    <path class="enf-hachura" d="M58 62 l7 -7 M60 68 l7 -7 M60 74 l6 -6 M57 56 l5 -5"/>${n ? `
    <g transform="translate(80 26) rotate(-12)"><text class="enf-go" font-size="17">ゴ</text></g>` : ""}${n > 1 ? `
    <g transform="translate(86 46) rotate(8)"><text class="enf-go g2" font-size="12">ゴ</text></g>
    <g transform="translate(16 20) rotate(-6)"><text class="enf-go g3" font-size="10">ゴ</text></g>` : ""}
  </g>`;
}

/* ------------------------------------------------------------ chapéus e capacetes (aba em y=0) */

const CAPACETE_SOLDADO = `
  <path class="enf-capacete" d="M-16 0 Q-15 -17 0 -17.5 Q15 -17 16 0 Q0 -3.5 -16 0 Z"/>
  <path class="enf-capacete-aba" d="M-19 .8 Q0 -5 19 .8 Q0 -1 -19 .8 Z"/>
  <path class="enf-rede" d="M-12 -3 L-4 -15 M-4 -2.5 L4 -16 M4 -2.5 L11 -13 M-13 -9 L12 -9 M-8 -14 L9 -14"/>
  <path class="enf-folha" d="M-6 -16 q-6 -6 -2 -11 q4 5 2 11 Z"/><path class="enf-folha" d="M3 -16.5 q2 -7 8 -8 q-1 6 -8 8 Z"/>`;

const CHAPEU_MAFIA = `
  <path class="enf-chapeu-aba" d="M-20 -1 Q0 -8 20 -1 Q12 3 0 2 Q-12 3 -20 -1 Z"/>
  <path class="enf-chapeu" d="M-11.5 -3 Q-13 -15.5 -6 -17.5 Q0 -14 6 -17.5 Q13 -15.5 11.5 -3 Q0 -6 -11.5 -3 Z"/>
  <path class="enf-chapeu-fita" d="M-11.8 -6.5 Q0 -9.5 11.8 -6.5 L11.6 -3.4 Q0 -6.4 -11.6 -3.4 Z"/>`;

/** Elmo fechado de cavaleiro (cobre a cabeça do peão) com pluma. */
const ELMO = `
  <path class="enf-metal" d="M36.5 43 V32 Q36.5 22.5 50 22.5 Q63.5 22.5 63.5 32 V43 Q63.5 51 50 51 Q36.5 51 36.5 43 Z"/>
  <path class="enf-fenda" d="M39.5 35.5 H60.5"/>
  <path class="enf-fenda fina" d="M50 39.5 V48 M45 41 V46 M55 41 V46"/>
  <path class="enf-pluma" d="M50 23 C44 13 50 6 59 3 C55 9 57 16 50 23 Z"/>`;

const PLUMA_CAVALO = `<path class="enf-pluma" d="M47 18 C44 9 50 3 58 1 C54 7 55 13 49 20 Z"/>`;
const BANDEIRA_TORRE = `<path class="enf-mastro" d="M50 22 V3"/><path class="enf-pluma enf-flamula" d="M50 4 L66 8.5 L50 13 Z"/>`;
const ESCUDO = `<path class="enf-escudo" d="M-7.5 -8 H7.5 V0 Q7.5 7.5 0 10.5 Q-7.5 7.5 -7.5 0 Z"/><path class="enf-cruz" d="M0 -5.5 V7.5 M-5 -1.5 H5"/>`;
const GRAVATA = `<path class="enf-gravata" d="M-2.6 -7 H2.6 L1.6 -3.6 L4.2 7.6 L0 11.6 L-4.2 7.6 L-1.6 -3.6 Z"/><path class="enf-gravata-no" d="M-2.6 -7 H2.6 L1.6 -3.6 H-1.6 Z"/>`;

/** Correia de munição (bandoleira) cruzando o corpo. */
const CORREIA = {
  r: "M36 51 L64 74", n: "M47 58 L71 74", b: "M41 61 L62 75", q: "M39 51 L63 74", k: "M39 52 L63 74",
};

/* ------------------------------------------------------------ montagem */

export function enfeite(tipo, estilo) {
  switch (estilo) {
    case "rosto":
      return ROSTO[tipo] || tipo === "n" ? rostinho(tipo) : "";
    case "anime":
      return (ROSTO[tipo] || tipo === "n" ? olhosAnime(tipo) : "") + faiscas(tipo);
    case "bizarro":
      return bizarro(tipo);
    case "medieval":
      if (tipo === "p") return ELMO;
      if (tipo === "n") return PLUMA_CAVALO;
      if (tipo === "r") return BANDEIRA_TORRE;
      return PEITO[tipo] ? `<g transform="${pos(PEITO[tipo])}">${ESCUDO}</g>` : "";
    case "soldado": {
      let s = CORREIA[tipo] ? `<path class="enf-correia" d="${CORREIA[tipo]}"/><path class="enf-balas" d="${CORREIA[tipo]}"/>` : "";
      if (TOPO[tipo]) s += `<g transform="${pos(TOPO[tipo])}">${CAPACETE_SOLDADO}</g>`;
      return s;
    }
    case "mafia": {
      let s = PEITO[tipo] && tipo !== "n" ? `<g transform="${pos(PEITO[tipo])}">${GRAVATA}</g>` : "";
      if (TOPO[tipo]) s += `<g transform="${pos(TOPO[tipo])}">${CHAPEU_MAFIA}</g>`;
      return s;
    }
    default:
      return "";
  }
}
