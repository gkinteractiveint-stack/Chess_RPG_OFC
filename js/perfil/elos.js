/**
 * elos.js — Ranqueada: elos (nomes como no LoL) e troféus (acumulados como no
 * Clash Royale). Puro: não sabe de tela nem de rede.
 *
 *   Ferro, Bronze, Prata, Ouro, Platina, Esmeralda e Diamante têm 4 divisões
 *   (IV → I), 100 troféus cada. Depois vêm Mestre, Grão-Mestre e Desafiante.
 *   Chegou num elo, não cai mais dele (o piso é o começo do elo), como as
 *   arenas do Clash Royale. As divisões dentro do elo dá para perder.
 *
 * Troféus por partida (pedido do jogo):
 *   vitória +30 · vitória por afogamento +19
 *   derrota ≈ −28 (−24 a −32: perde menos para quem tem mais troféus)
 *   derrota por afogamento −19 · empate +12 para cada
 */

export const MODOS_RANQUEADA = ["classico", "gigante", "tps", "clashing"];
/** Tempo de cada modo na ranqueada (todo mundo joga igual). */
export const TEMPO_RANQUEADA = { classico: "10+0", gigante: "10+0", tps: "10+0", clashing: "10+0" };

const DIVISAO = 100;
const ROMANO = ["IV", "III", "II", "I"];

export const ELOS = [
  { id: "ferro", nome: "Ferro", cor: "#8a7f76", cor2: "#4d4540", divisoes: 4 },
  { id: "bronze", nome: "Bronze", cor: "#c98a52", cor2: "#7a4a24", divisoes: 4 },
  { id: "prata", nome: "Prata", cor: "#cfd9e4", cor2: "#7f8ea0", divisoes: 4 },
  { id: "ouro", nome: "Ouro", cor: "#ffd46b", cor2: "#b8861b", divisoes: 4 },
  { id: "platina", nome: "Platina", cor: "#5fe0cf", cor2: "#1f8a80", divisoes: 4 },
  { id: "esmeralda", nome: "Esmeralda", cor: "#4fe38d", cor2: "#16854a", divisoes: 4 },
  { id: "diamante", nome: "Diamante", cor: "#8fc2ff", cor2: "#3a62c4", divisoes: 4 },
  { id: "mestre", nome: "Mestre", cor: "#d08cff", cor2: "#7a2fc0", divisoes: 1, tamanho: 500 },
  { id: "graoMestre", nome: "Grão-Mestre", cor: "#ff7a7a", cor2: "#b3262f", divisoes: 1, tamanho: 700 },
  { id: "desafiante", nome: "Desafiante", cor: "#fff0a8", cor2: "#e0a100", divisoes: 1, tamanho: Infinity },
];
// começo de cada elo em troféus
{
  let t = 0;
  for (const e of ELOS) {
    e.min = t;
    e.tamanho ??= e.divisoes * DIVISAO;
    t += e.tamanho;
  }
}

/**
 * Onde está quem tem `trofeus`:
 * { indice, elo, nome ("Prata II"), divisao ("II"|""), min, proximo (troféus do
 *   próximo degrau, ou null no topo), progresso 0..1, piso (não cai abaixo) }
 */
export function eloDe(trofeus) {
  const t = Math.max(0, Math.floor(Number(trofeus) || 0));
  let i = ELOS.length - 1;
  while (i > 0 && t < ELOS[i].min) i--;
  const elo = ELOS[i];
  let divisao = "", min = elo.min, proximo = Number.isFinite(elo.tamanho) ? elo.min + elo.tamanho : null;
  if (elo.divisoes > 1) {
    const d = Math.min(elo.divisoes - 1, Math.floor((t - elo.min) / DIVISAO));
    divisao = ROMANO[d];
    min = elo.min + d * DIVISAO;
    proximo = min + DIVISAO;
  }
  const progresso = proximo === null ? 1 : (t - min) / (proximo - min);
  return { indice: i, elo, nome: divisao ? `${elo.nome} ${divisao}` : elo.nome, divisao, min, proximo, progresso, piso: elo.min, trofeus: t };
}

/**
 * Troféus que a partida vale para mim.
 * @param {"vitoria"|"derrota"|"empate"} resultado
 * @param {{afogamento?: boolean, meus?: number, adversario?: number}} o
 */
export function trofeusDaPartida(resultado, { afogamento = false, meus = 0, adversario = 0 } = {}) {
  if (resultado === "vitoria") return afogamento ? 19 : 30;
  if (resultado === "derrota") {
    if (afogamento) return -19;
    // quem tem mais troféus que o adversário perde um pouco mais (e vice-versa): média −28
    const ajuste = Math.max(-4, Math.min(4, Math.round((meus - adversario) / 50)));
    return -(28 + ajuste);
  }
  return 12;
}

/** Aplica a variação respeitando o piso do elo (como as arenas do Clash Royale). */
export function aplicarTrofeus(trofeus, delta) {
  const atual = Math.max(0, Math.floor(Number(trofeus) || 0));
  return Math.max(eloDe(atual).piso, atual + delta);
}

/** Faixa da sequência de vitórias (para juntar gente "no mesmo embalo"). */
export const faixaSequencia = (seq) => (seq >= 4 ? 2 : seq >= 2 ? 1 : 0);

/**
 * Busca de partida: dois tickets combinam?
 *   até 6 s  → troféus parecidos (±120) e a mesma faixa de sequência;
 *   depois   → mesmo elo ou um abaixo/acima (que compense).
 * (Se ninguém aparecer, quem busca joga contra um jogador da mesa — ver buscaRanqueada.js.)
 * @param {{trofeus:number, seq:number}} a
 * @param {{trofeus:number, seq:number}} b
 * @param {number} esperaMs  a maior espera dos dois
 */
export function combinam(a, b, esperaMs) {
  const d = Math.abs((a.trofeus || 0) - (b.trofeus || 0));
  if (esperaMs < FAIXA_ESTRITA_MS) return d <= 120 && faixaSequencia(a.seq || 0) === faixaSequencia(b.seq || 0);
  return Math.abs(eloDe(a.trofeus).indice - eloDe(b.trofeus).indice) <= 1;
}
export const FAIXA_ESTRITA_MS = 6000;

/** Nota de um par (menor = melhor): troféus perto e sequências parecidas. */
export const distanciaPar = (a, b) => Math.abs((a.trofeus || 0) - (b.trofeus || 0)) + 30 * Math.abs(faixaSequencia(a.seq || 0) - faixaSequencia(b.seq || 0));

/** SVG do emblema do elo (escudo com a cor do elo e a divisão). */
export function emblemaSvg(trofeus, tamanho = 64) {
  const { elo, divisao, indice } = eloDe(trofeus);
  const id = `em-${elo.id}-${Math.random().toString(36).slice(2, 7)}`;
  const pontas = indice >= 7 ? `<path d="M32 3l5 9 10-4-3 10 10 2-8 7" fill="${elo.cor}" opacity=".9"/><path d="M32 3l-5 9-10-4 3 10-10 2 8 7" fill="${elo.cor}" opacity=".9"/>` : "";
  const asas = indice >= 4 ? `<path d="M10 24c-6 6-7 16-2 24 2-7 6-11 10-13z" fill="${elo.cor2}"/><path d="M54 24c6 6 7 16 2 24-2-7-6-11-10-13z" fill="${elo.cor2}"/>` : "";
  return `<svg class="emblema-elo" viewBox="0 0 64 64" width="${tamanho}" height="${tamanho}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${elo.cor}"/><stop offset="1" stop-color="${elo.cor2}"/></linearGradient></defs>
    ${pontas}${asas}
    <path d="M32 6l20 8v16c0 13-8 22-20 28C20 52 12 43 12 30V14z" fill="url(#${id})" stroke="rgba(0,0,0,.45)" stroke-width="2"/>
    <path d="M32 12l14 6v12c0 9-5 16-14 21-9-5-14-12-14-21V18z" fill="rgba(255,255,255,.16)"/>
    <text x="32" y="${divisao ? 37 : 39}" text-anchor="middle" font-family="Fredoka, Nunito, sans-serif" font-weight="800" font-size="${divisao ? 15 : 18}" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="1">${divisao || "★"}</text>
  </svg>`;
}
