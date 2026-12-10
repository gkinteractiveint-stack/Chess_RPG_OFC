/**
 * clashing.js — Modo Clashing: xadrez de preparo com cartas.
 *
 *   • Cada lado começa só com o Rei (3 de vida) e 3 cartas na mão.
 *   • Rodadas simultâneas: os dois montam o plano em segredo AO MESMO TEMPO
 *     (ninguém espera o outro); quando os dois confirmam, a rodada se resolve:
 *       1) invocações (só nas 3 primeiras fileiras de quem invoca) e muralhas;
 *       2) feitiços de proteção (Escudo, Cura) e depois os Raios;
 *       3) COMBATE: todas as peças agem uma vez, alternando os lados — ninguém
 *          controla: cada peça escolhe sozinha (golpear o Rei > capturar quem
 *          ameaça o próprio Rei > boa captura > avançar para o Rei inimigo);
 *       4) fim da rodada: +2 de energia (máx. 10), compra 1 carta (mão máx. 6).
 *   • A peça que alcança o Rei inimigo dá 1 de dano e SOME. Rei com 0 de vida perde.
 *   • Poderes: Peão vira Dama na última fileira; Cavalo age já na rodada em que
 *     entra (as outras peças "acordam" só na rodada seguinte); Bispo abençoa as
 *     aliadas vizinhas com escudo; Torre já entra blindada; Dama age 2 vezes.
 *
 * A jogada é { cartas: [{ i: índiceNaMão, casa }] } (lista vazia = só "Pronto").
 * Tudo é determinístico a partir do estado (o baralho usa um sorteio guardado
 * no próprio estado), então o host e os clientes chegam ao mesmo resultado.
 */
import { corOposta } from "./interface.js";

const N = 8;
const LETRAS = "abcdefgh";
const COR = { w: "brancas", b: "pretas" };
const DE_COR = { brancas: "w", pretas: "b" };
const outro = (v) => (v === "w" ? "b" : "w");

export const VIDA_REI = 3;
export const ENERGIA_INICIAL = 3;
export const ENERGIA_RODADA = 2;
export const ENERGIA_MAX = 10;
export const MAO_INICIAL = 3;
export const MAO_MAX = 6;
export const LIMITE_RODADAS = 30;
export const MURALHA_DURA = 3;

/** Cartas: peças (entram no tabuleiro) e feitiços. alvo diz onde a carta pode cair. */
export const CARTAS = {
  p: { nome: "Peão", custo: 1, alvo: "zona", poder: "Chegou na última fileira? Vira Dama." },
  n: { nome: "Cavalo", custo: 3, alvo: "zona", poder: "Investida: age já na rodada em que entra." },
  b: { nome: "Bispo", custo: 3, alvo: "zona", poder: "Bênção: ao entrar, dá escudo às aliadas vizinhas." },
  r: { nome: "Torre", custo: 4, alvo: "zona", poder: "Blindada: já entra com escudo." },
  q: { nome: "Dama", custo: 6, alvo: "zona", poder: "Fúria: age 2 vezes por rodada." },
  escudo: { nome: "Escudo", custo: 1, alvo: "aliada", poder: "Uma peça sua aguenta 1 golpe." },
  muralha: { nome: "Muralha", custo: 2, alvo: "zona", poder: "Bloco na sua área por 3 rodadas." },
  raio: { nome: "Raio", custo: 3, alvo: "inimiga", poder: "Destrói uma peça inimiga (escudo segura)." },
  cura: { nome: "Cura", custo: 4, alvo: "nenhum", poder: "Seu Rei recupera 1 de vida." },
};
const PECAS = new Set(["p", "n", "b", "r", "q"]);
const BARALHO = [
  "p", "p", "p", "p", "p", "p", "n", "n", "n", "b", "b", "b", "r", "r", "q",
  "escudo", "escudo", "muralha", "raio", "cura",
];
/** Quanto uma peça evita casas atacadas (baixo = exército corajoso). */
let PERIGO = 3;
const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const SIMBOLO = { p: "♙", n: "♘", b: "♗", r: "♖", q: "♕", escudo: "🛡", muralha: "🧱", raio: "⚡", cura: "❤" };

/* ------------------------------------------------------------ casas */

const col = (i) => i % N;
const lin = (i) => (i / N) | 0;
const nomeCasa = (i) => LETRAS[col(i)] + (lin(i) + 1);
function indice(casa) {
  if (typeof casa !== "string" || !/^[a-h][1-8]$/.test(casa)) return -1;
  return (casa.charCodeAt(1) - 49) * N + (casa.charCodeAt(0) - 97);
}
const cheb = (a, b) => Math.max(Math.abs(col(a) - col(b)), Math.abs(lin(a) - lin(b)));
/** Área de invocação: as 3 fileiras de quem invoca. */
const naZona = (v, i) => (v === "w" ? lin(i) <= 2 : lin(i) >= N - 3);
const CAVALO = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const RAIOS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
RAIOS.q = [...RAIOS.b, ...RAIOS.r];

/* ------------------------------------------------------------ sorteio (no estado) */

function sortear(s) {
  s.seed = (s.seed + 0x6d2b79f5) >>> 0;
  let t = s.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function embaralhar(s, lista) {
  const a = [...lista];
  for (let k = a.length - 1; k > 0; k--) {
    const j = Math.floor(sortear(s) * (k + 1));
    [a[k], a[j]] = [a[j], a[k]];
  }
  return a;
}
function comprar(s, v) {
  if (s.mao[v].length >= MAO_MAX) return null;
  if (!s.bar[v].length) s.bar[v] = embaralhar(s, BARALHO);
  const c = s.bar[v].shift();
  s.mao[v].push(c);
  return c;
}

/* ------------------------------------------------------------ estado */

function clonar(s) {
  return {
    ...s,
    tab: s.tab.map((p) => p && { ...p }),
    hp: { ...s.hp }, en: { ...s.en },
    mao: { w: [...s.mao.w], b: [...s.mao.b] },
    bar: { w: [...s.bar.w], b: [...s.bar.b] },
    mu: s.mu.map((m) => ({ ...m })),
    plano: { w: s.plano.w && s.plano.w.map((c) => ({ ...c })), b: s.plano.b && s.plano.b.map((c) => ({ ...c })) },
    hist: [...s.hist],
    fim: s.fim && { ...s.fim },
  };
}

function estadoNovo(seed) {
  const s = {
    r: 1, vez: "w", tab: new Array(N * N).fill(null),
    hp: { w: VIDA_REI, b: VIDA_REI }, en: { w: ENERGIA_INICIAL, b: ENERGIA_INICIAL },
    mao: { w: [], b: [] }, bar: { w: [], b: [] }, mu: [],
    seed: seed >>> 0, plano: { w: null, b: null }, nid: 0, ult: null, hist: [], fim: null,
  };
  s.tab[indice("e1")] = { c: "w", t: "k", id: ++s.nid };
  s.tab[indice("e8")] = { c: "b", t: "k", id: ++s.nid };
  for (const v of ["w", "b"]) {
    s.bar[v] = embaralhar(s, BARALHO);
    for (let k = 0; k < MAO_INICIAL; k++) comprar(s, v);
    // Mão inicial justa: pelo menos 2 peças para invocar.
    while (s.mao[v].filter((c) => PECAS.has(c)).length < 2) {
      const f = s.mao[v].findIndex((c) => !PECAS.has(c));
      const p = s.bar[v].findIndex((c) => PECAS.has(c));
      [s.mao[v][f], s.bar[v][p]] = [s.bar[v][p], s.mao[v][f]];
    }
  }
  return s;
}

/** Monta um estado à mão (testes): pecas { e4: "wn", ... }, escudos ["e4"], muralhas ["d3"]. */
export function estadoDeTeste({ pecas = {}, escudos = [], muralhas = [], mao = {}, en = {}, hp = {}, r = 1, vez = "w", seed = 7 } = {}) {
  const s = estadoNovo(seed);
  s.tab.fill(null);
  s.r = r; s.vez = vez;
  for (const [casa, cod] of Object.entries(pecas)) s.tab[indice(casa)] = { c: cod[0], t: cod[1], id: ++s.nid };
  for (const c of escudos) s.tab[indice(c)].e = 1;
  for (const c of muralhas) s.mu.push({ i: indice(c), ate: r + MURALHA_DURA - 1 });
  if (mao.w) s.mao.w = [...mao.w];
  if (mao.b) s.mao.b = [...mao.b];
  Object.assign(s.en, en);
  Object.assign(s.hp, hp);
  return s;
}

const muralhaEm = (s, i) => s.mu.some((m) => m.i === i);
const posRei = (s, v) => s.tab.findIndex((p) => p && p.t === "k" && p.c === v);

/* ------------------------------------------------------------ movimento das peças */

/** Para onde a peça em i pode ir agora: [{ para, captura }] (captura inclui golpe no Rei). */
function destinos(s, i) {
  const p = s.tab[i];
  const out = [];
  const c0 = col(i), l0 = lin(i);
  const dentro = (c, l) => c >= 0 && c < N && l >= 0 && l < N;
  const tentar = (c, l) => {
    const j = l * N + c;
    if (muralhaEm(s, j)) return false;
    const q = s.tab[j];
    if (!q) { out.push({ para: j, captura: false }); return true; }
    if (q.c !== p.c) out.push({ para: j, captura: true });
    return false;
  };
  if (p.t === "p") {
    const d = p.c === "w" ? 1 : -1;
    const l = l0 + d;
    if (dentro(c0, l)) {
      const j = l * N + c0;
      if (!s.tab[j] && !muralhaEm(s, j)) out.push({ para: j, captura: false });
    }
    for (const dc of [-1, 1]) {
      if (!dentro(c0 + dc, l)) continue;
      const j = l * N + c0 + dc;
      const q = s.tab[j];
      if (q && q.c !== p.c) out.push({ para: j, captura: true });
    }
  } else if (p.t === "n") {
    for (const [dc, dl] of CAVALO) if (dentro(c0 + dc, l0 + dl)) tentar(c0 + dc, l0 + dl);
  } else if (RAIOS[p.t]) {
    for (const [dc, dl] of RAIOS[p.t]) {
      let c = c0 + dc, l = l0 + dl;
      while (dentro(c, l) && tentar(c, l)) { c += dc; l += dl; }
    }
  }
  return out;
}

const alcanca = (s, i, alvo) => destinos(s, i).some((d) => d.para === alvo);

/** Alguma peça (não Rei) da cor v alcança a casa j? */
function atacadaPor(s, j, v) {
  for (let k = 0; k < s.tab.length; k++) {
    const q = s.tab[k];
    if (q && q.c === v && q.t !== "k" && alcanca(s, k, j)) return true;
  }
  return false;
}

/** Faz de conta que a peça de "de" está em "para", roda fn e desfaz. */
function supondo(s, de, para, fn) {
  const p = s.tab[de], antes = s.tab[para];
  s.tab[para] = p; s.tab[de] = null;
  try { return fn(); } finally { s.tab[de] = p; s.tab[para] = antes; }
}

function promover(s, i, passos, de) {
  const p = s.tab[i];
  if (p.t === "p" && lin(i) === (p.c === "w" ? N - 1 : 0)) {
    p.t = "q";
    foto(s, passos, "promover", { de, para: i, cor: p.c });
    return true;
  }
  return false;
}

/** Uma peça age sozinha. */
function agir(s, i, passos) {
  const p = s.tab[i];
  const v = p.c, o = outro(v);
  const reiO = posRei(s, o), reiV = posRei(s, v);
  const opcoes = destinos(s, i);
  // 1) Alcança o Rei inimigo: golpe! A peça some.
  if (opcoes.some((d) => d.para === reiO)) {
    s.hp[o] = Math.max(0, s.hp[o] - 1);
    s.tab[i] = null;
    foto(s, passos, "golpe", { de: i, para: reiO, cor: v, peca: p.t });
    return;
  }
  // 2) Capturas: primeiro quem ameaça o meu Rei, depois uma troca que valha a pena.
  const caps = opcoes.filter((d) => d.captura);
  let alvo = null;
  const ameacas = caps.filter((d) => reiV >= 0 && alcanca(s, d.para, reiV));
  if (ameacas.length) alvo = melhorAlvo(s, ameacas);
  else {
    const boas = caps.filter((d) => {
      const q = s.tab[d.para];
      if (VALOR[q.t] >= VALOR[p.t] || q.e) return true;
      return !supondo(s, i, d.para, () => atacadaPor(s, d.para, o)); // ninguém revida
    });
    if (boas.length) alvo = melhorAlvo(s, boas);
  }
  if (alvo) { capturar(s, i, alvo.para, passos); return; }
  // 3) Avança para o Rei inimigo (fica parada se nada for melhor).
  const nota = (j) => supondo(s, i, j, () => {
    let n = -5 * cheb(j, reiO);
    if (reiO >= 0 && alcanca(s, j, reiO)) n += 60;
    if (atacadaPor(s, j, o)) n -= (p.e ? 1 : PERIGO) * VALOR[p.t];
    return n;
  });
  let melhor = null, melhorNota = (() => {
    let n = -5 * cheb(i, reiO) - 4;
    if (atacadaPor(s, i, o)) n -= (p.e ? 1 : PERIGO) * VALOR[p.t];
    return n;
  })();
  for (const d of opcoes) {
    if (d.captura) continue;
    const n = nota(d.para);
    if (n > melhorNota) { melhorNota = n; melhor = d.para; }
  }
  if (melhor === null) return;
  s.tab[melhor] = p; s.tab[i] = null;
  if (!promover(s, melhor, passos, i)) foto(s, passos, "mover", { de: i, para: melhor, cor: v });
}

function melhorAlvo(s, lista) {
  let m = null;
  for (const d of lista) {
    const q = s.tab[d.para];
    const n = VALOR[q.t] * 10 - (q.e ? 5 : 0);
    if (!m || n > m.n) m = { ...d, n };
  }
  return m;
}

function capturar(s, i, j, passos) {
  const p = s.tab[i], q = s.tab[j];
  if (q.e) {
    q.e = 0; // o escudo segura o golpe e o atacante fica onde estava
    foto(s, passos, "bloqueio", { de: i, para: j, cor: p.c });
    return;
  }
  s.tab[j] = p; s.tab[i] = null;
  foto(s, passos, "captura", { de: i, para: j, cor: p.c, peca: q.t });
  promover(s, j, passos, j);
}

/* ------------------------------------------------------------ resolução da rodada */

/** Guarda um quadro da rodada (para a UI animar passo a passo). */
function foto(s, passos, tipo, extra = {}) {
  if (!passos) return;
  const pc = [];
  for (let k = 0; k < s.tab.length; k++) {
    const q = s.tab[k];
    if (q) pc.push([k, q.c + q.t, q.e ? 1 : 0]);
  }
  const fila = s._fila ? filaRestante(s, s._fila, s._k) : undefined;
  passos.push({ tipo, ...extra, pc, hp: [s.hp.w, s.hp.b], mu: s.mu.map((m) => m.i), ...(fila ? { fila } : {}) });
}

/** Custo e validação de um plano (cartas da mão de v). Devolve { lista } ou { erro }. */
function validarPlano(s, v, cartas) {
  if (!Array.isArray(cartas)) return { erro: "Plano inválido" };
  if (cartas.length > s.mao[v].length) return { erro: "Cartas demais" };
  const usadas = new Set(), ocupadas = new Set();
  let custo = 0;
  const lista = [];
  for (const c of cartas) {
    const i = c?.i;
    if (!Number.isInteger(i) || i < 0 || i >= s.mao[v].length || usadas.has(i)) return { erro: "Carta inválida" };
    usadas.add(i);
    const carta = s.mao[v][i];
    const def = CARTAS[carta];
    custo += def.custo;
    let alvo = -1;
    if (def.alvo !== "nenhum") {
      alvo = indice(c.casa);
      if (alvo < 0) return { erro: "Casa inválida" };
      const q = s.tab[alvo];
      if (def.alvo === "zona") {
        if (!naZona(v, alvo)) return { erro: "Só dá para invocar nas suas 3 primeiras fileiras" };
        if (q || muralhaEm(s, alvo) || ocupadas.has(alvo)) return { erro: "Essa casa está ocupada" };
        ocupadas.add(alvo);
      } else if (def.alvo === "aliada") {
        if (!q || q.c !== v || q.t === "k") return { erro: "O escudo vai numa peça sua" };
      } else if (def.alvo === "inimiga") {
        if (!q || q.c === v || q.t === "k") return { erro: "O raio vai numa peça inimiga (não no Rei)" };
      }
    }
    lista.push({ i, carta, alvo });
  }
  if (custo > s.en[v]) return { erro: "Energia insuficiente" };
  return { lista, custo };
}

const textoPlano = (plano) => (plano.length
  ? plano.map((c) => `${SIMBOLO[c.carta]}${c.alvo >= 0 ? nomeCasa(c.alvo) : ""}`).join(" ")
  : "—");

/** As duas mãos foram confirmadas: tudo acontece. */
function resolver(s, completo = true) {
  const passos = completo ? [] : null;
  const planos = { w: s.plano.w || [], b: s.plano.b || [] };
  // Paga e tira as cartas da mão.
  for (const v of ["w", "b"]) {
    s.en[v] -= planos[v].reduce((t, c) => t + CARTAS[c.carta].custo, 0);
    const fora = new Set(planos[v].map((c) => c.i));
    s.mao[v] = s.mao[v].filter((_, k) => !fora.has(k));
  }
  // 1) Invocações e muralhas.
  for (const v of ["w", "b"]) {
    for (const c of planos[v]) {
      if (PECAS.has(c.carta)) {
        if (s.tab[c.alvo] || muralhaEm(s, c.alvo)) continue;
        const p = { c: v, t: c.carta, id: ++s.nid, nova: c.carta !== "n" };
        if (c.carta === "r") p.e = 1;
        s.tab[c.alvo] = p;
        if (c.carta === "b") {
          for (let k = 0; k < s.tab.length; k++) {
            const q = s.tab[k];
            if (q && k !== c.alvo && q.c === v && q.t !== "k" && cheb(k, c.alvo) === 1) q.e = 1;
          }
        }
        foto(s, passos, "invocar", { para: c.alvo, cor: v, carta: c.carta });
      } else if (c.carta === "muralha") {
        if (s.tab[c.alvo] || muralhaEm(s, c.alvo)) continue;
        s.mu.push({ i: c.alvo, ate: s.r + MURALHA_DURA - 1 });
        foto(s, passos, "muralha", { para: c.alvo, cor: v, carta: "muralha" });
      }
    }
  }
  // 2) Proteção primeiro (Escudo, Cura), depois os Raios.
  for (const v of ["w", "b"]) {
    for (const c of planos[v]) {
      if (c.carta === "escudo") {
        const q = s.tab[c.alvo];
        if (!q || q.c !== v || q.t === "k") continue;
        q.e = 1;
        foto(s, passos, "escudo", { para: c.alvo, cor: v, carta: "escudo" });
      } else if (c.carta === "cura") {
        s.hp[v] = Math.min(VIDA_REI, s.hp[v] + 1);
        foto(s, passos, "cura", { para: posRei(s, v), cor: v, carta: "cura" });
      }
    }
  }
  for (const v of ["w", "b"]) {
    for (const c of planos[v]) {
      if (c.carta !== "raio") continue;
      const q = s.tab[c.alvo];
      if (!q || q.c === v || q.t === "k") continue;
      if (q.e) { q.e = 0; foto(s, passos, "raioEscudo", { para: c.alvo, cor: v, carta: "raio" }); }
      else { s.tab[c.alvo] = null; foto(s, passos, "raio", { para: c.alvo, cor: v, carta: "raio", peca: q.t }); }
    }
  }
  // 3) Combate.
  combate(s, passos);
  // 4) Fim da rodada.
  const r = s.r;
  for (const q of s.tab) if (q) delete q.nova;
  s.mu = s.mu.filter((m) => m.ate > r);
  const golpes = passos ? passos.filter((p) => p.tipo === "golpe") : [];
  const sufixo = golpes.length ? ` 👑${golpes.map((g) => (g.cor === "w" ? "−⚫" : "−⚪")).join("")}` : "";
  s.hist[s.hist.length - 1] = textoPlano(planos.w);
  s.hist.push(textoPlano(planos.b) + sufixo);
  if (s.hp.w <= 0 && s.hp.b <= 0) s.fim = { tipo: "clashDuplo", vencedor: null };
  else if (s.hp.w <= 0) s.fim = { tipo: "reiDerrubado", vencedor: COR.b };
  else if (s.hp.b <= 0) s.fim = { tipo: "reiDerrubado", vencedor: COR.w };
  else if (r >= LIMITE_RODADAS) {
    s.fim = { tipo: "limiteRodadas", vencedor: s.hp.w > s.hp.b ? COR.w : s.hp.b > s.hp.w ? COR.b : null };
  }
  s.r = r + 1;
  s.vez = "w";
  s.plano = { w: null, b: null };
  for (const v of ["w", "b"]) {
    s.en[v] = Math.min(ENERGIA_MAX, s.en[v] + ENERGIA_RODADA);
    comprar(s, v);
  }
  if (passos) s.ult = { r, passos };
}

/**
 * Ordem do combate: os dois lados alternam (quem começa troca a cada rodada);
 * dentro de cada lado, age primeiro quem está mais perto do Rei inimigo.
 * A Dama (Fúria) entra de novo no fim da fila do lado dela. → [ids]
 */
function filaCombate(s) {
  const filas = { w: [], b: [] };
  for (const v of ["w", "b"]) {
    const rei = posRei(s, outro(v));
    const minhas = [];
    s.tab.forEach((q, k) => { if (q && q.c === v && q.t !== "k" && !q.nova) minhas.push({ id: q.id, k, q }); });
    minhas.sort((a, b) => cheb(a.k, rei) - cheb(b.k, rei) || a.k - b.k);
    filas[v] = minhas.map((m) => m.id);
    for (const m of minhas) if (m.q.t === "q") filas[v].push(m.id);
  }
  const primeiro = s.r % 2 === 1 ? "w" : "b";
  const a = filas[primeiro], b = filas[outro(primeiro)];
  const fila = [];
  for (let k = 0; k < Math.max(a.length, b.length); k++) {
    if (a[k] !== undefined) fila.push(a[k]);
    if (b[k] !== undefined) fila.push(b[k]);
  }
  return fila;
}

/** O que ainda falta agir: [[casa, número na fila]] (números a partir de 1). */
function filaRestante(s, fila, desde) {
  const out = [];
  for (let k = desde; k < fila.length; k++) {
    const i = s.tab.findIndex((q) => q && q.id === fila[k]);
    if (i >= 0) out.push([i, k + 1]);
  }
  return out;
}

function combate(s, passos) {
  const fila = filaCombate(s);
  s._fila = fila;
  s._k = 0;
  if (fila.length) foto(s, passos, "ordem");
  for (let k = 0; k < fila.length; k++) {
    s._k = k + 1;
    const i = s.tab.findIndex((q) => q && q.id === fila[k]);
    if (i >= 0) agir(s, i, passos);
  }
  delete s._fila;
  delete s._k;
}

/* ------------------------------------------------------------ bot */

function avaliar(s, v) {
  const o = outro(v);
  if (s.fim) {
    if (!s.fim.vencedor) return 0;
    return s.fim.vencedor === COR[v] ? 100000 : -100000;
  }
  let n = (s.hp[v] - s.hp[o]) * 300;
  const reis = { w: posRei(s, "w"), b: posRei(s, "b") };
  for (let k = 0; k < s.tab.length; k++) {
    const q = s.tab[k];
    if (!q || q.t === "k") continue;
    const perto = 7 - cheb(k, reis[outro(q.c)]);
    let val = VALOR[q.t] * 10 + perto * 1.5 + (q.e ? 6 : 0);
    if (cheb(k, reis[q.c]) <= 2) val += 3; // guarda do próprio Rei
    n += q.c === v ? val : -val;
  }
  n += (s.en[v] - s.en[o]) * 1.2;
  return n;
}

/** Plano aleatório que cabe na energia (e alvos válidos). */
function planoAleatorio(s, v, gasto = 0.85) {
  const ordem = s.mao[v].map((_, k) => k).sort(() => Math.random() - 0.5);
  let en = s.en[v];
  const usadas = new Set();
  const plano = [];
  const livresZona = [];
  for (let k = 0; k < s.tab.length; k++) if (naZona(v, k) && !s.tab[k] && !muralhaEm(s, k)) livresZona.push(k);
  const reiO = posRei(s, outro(v));
  for (const i of ordem) {
    const carta = s.mao[v][i];
    const def = CARTAS[carta];
    if (def.custo > en || Math.random() > gasto) continue;
    let alvo = -1;
    if (def.alvo === "zona") {
      const ok = livresZona.filter((k) => !usadas.has(k));
      if (!ok.length) continue;
      // de preferência as colunas que miram o Rei inimigo e a fileira da frente
      ok.sort((x, y) => (Math.abs(col(x) - col(reiO)) - Math.abs(col(y) - col(reiO))) + (Math.random() - 0.5) * 6);
      alvo = ok[Math.floor(Math.random() * Math.min(ok.length, 6))];
      usadas.add(alvo);
    } else if (def.alvo === "aliada" || def.alvo === "inimiga") {
      const cor = def.alvo === "aliada" ? v : outro(v);
      const ok = [];
      s.tab.forEach((q, k) => { if (q && q.c === cor && q.t !== "k") ok.push(k); });
      if (!ok.length) continue;
      ok.sort((x, y) => VALOR[s.tab[y].t] - VALOR[s.tab[x].t]);
      alvo = ok[Math.floor(Math.random() * Math.min(ok.length, 3))];
    } else if (carta === "cura" && s.hp[v] >= VIDA_REI) continue;
    en -= def.custo;
    plano.push({ i, casa: alvo >= 0 ? nomeCasa(alvo) : null });
  }
  return plano;
}

function simular(s, v, cartas, rodadas) {
  const sim = clonar(s);
  const val = validarPlano(sim, v, cartas);
  if (val.erro) return -Infinity;
  sim.plano = { w: null, b: null };
  sim.plano[v] = val.lista;
  sim.hist.push("");
  resolver(sim, false);
  for (let k = 1; k < rodadas && !sim.fim; k++) { sim.hist.push(""); resolver(sim, false); }
  return avaliar(sim, v);
}

async function jogadaBot(estado, nivel = "medio", cor = null) {
  const s = clonar(estado);
  const v = cor ? DE_COR[cor] : s.vez;
  s.plano[outro(v)] = null; // o bot não espia o plano de quem já confirmou
  const cfg = { facil: { n: 4, rod: 1, gasto: 0.6 }, medio: { n: 60, rod: 2, gasto: 0.85 }, dificil: { n: 400, rod: 3, gasto: 0.9 } }[nivel] || { n: 45, rod: 2, gasto: 0.85 };
  const prazo = Date.now() + 700;
  let melhor = [], melhorNota = simular(s, v, [], cfg.rod);
  for (let k = 0; k < cfg.n && Date.now() < prazo; k++) {
    const plano = planoAleatorio(s, v, cfg.gasto);
    const n = simular(s, v, plano, cfg.rod) + (nivel === "facil" ? Math.random() * 40 : Math.random() * 2);
    if (n > melhorNota) { melhorNota = n; melhor = plano; }
  }
  return { cartas: melhor };
}

/* ------------------------------------------------------------ contrato */

function expandirPecas(pc, hp) {
  const m = {};
  for (const [k, cod, e] of pc) {
    const v = cod[0], t = cod[1];
    const peca = { cor: COR[v], tipo: t };
    if (e) peca.escudo = true;
    if (t === "k") { peca.hp = hp[v === "w" ? 0 : 1]; peca.hpMax = VIDA_REI; }
    m[nomeCasa(k)] = peca;
  }
  return m;
}

/** [[i, n]] → [{ casa, cor, n: [números] }] (a Dama aparece com 2 números). */
function agruparFila(fila, pc) {
  const cor = {};
  for (const x of pc) if (x) cor[x[0]] = COR[x[1][0]];
  const m = new Map();
  for (const [i, n] of fila) {
    if (!m.has(i)) m.set(i, { casa: nomeCasa(i), cor: cor[i] || null, n: [] });
    m.get(i).n.push(n);
  }
  return [...m.values()];
}

export const Clashing = {
  // Fica fora da partida local (dois no mesmo aparelho): só contra o bot e online.
  info: { id: "clashing", nome: "Clashing", colunas: N, linhas: N, modos: ["bot", "online"] },
  clashing: true,

  estadoInicial() { return estadoNovo((Math.random() * 2 ** 32) >>> 0); },

  jogadasLegais() { return []; }, // ninguém mexe peça: o jogador só joga cartas

  // Os dois planejam juntos: quem ainda não confirmou pode jogar (vezDe = quem falta).
  simultaneo: true,
  podeJogar(s, cor) { return !s.fim && Boolean(DE_COR[cor]) && !s.plano[DE_COR[cor]]; },
  ambosJogam(s) { return !s.fim && !s.plano.w && !s.plano.b; },
  chaveRodada(s) { return s.r; },

  aplicar(estado, jogada, cor = null) {
    if (estado.fim) return { erro: "A partida já terminou" };
    const v = cor ? DE_COR[cor] : estado.vez;
    if (!v) return { erro: "Cor inválida" };
    if (estado.plano[v]) return { erro: "Você já confirmou" };
    const val = validarPlano(estado, v, jogada?.cartas ?? []);
    if (val.erro) return { erro: val.erro };
    const s = clonar(estado);
    s.plano[v] = val.lista;
    const base = { de: null, para: null, captura: false, semDeslize: true, clashing: true };
    if (!s.plano[outro(v)]) {
      s.vez = outro(v); // falta o outro confirmar
      s.hist.push("⏳");
      return { estado: s, lance: { ...base, san: "⏳" } };
    }
    const r = s.r;
    resolver(s);
    return { estado: s, lance: { ...base, san: s.hist[s.hist.length - 1], rodada: r } };
  },

  resultado(s) { return s.fim; },
  serializar(s) { return JSON.stringify(s); },
  desserializar(t) { return JSON.parse(t); },

  pecas(s) {
    const pc = [];
    s.tab.forEach((q, k) => { if (q) pc.push([k, q.c + q.t, q.e ? 1 : 0]); });
    return expandirPecas(pc, [s.hp.w, s.hp.b]);
  },
  vezDe(s) { return COR[s.vez]; },
  casaEmXeque() { return null; },
  historico(s) { return s.hist; },
  temMaterialParaMate() { return true; },

  extras(s) {
    const livres = { brancas: [], pretas: [] };
    for (let k = 0; k < s.tab.length; k++) {
      if (s.tab[k] || muralhaEm(s, k)) continue;
      if (naZona("w", k)) livres.brancas.push(nomeCasa(k));
      if (naZona("b", k)) livres.pretas.push(nomeCasa(k));
    }
    const escudos = [];
    s.tab.forEach((q, k) => { if (q?.e) escudos.push(nomeCasa(k)); });
    const passos = s.ult ? s.ult.passos.map((p) => ({
      tipo: p.tipo,
      cor: p.cor ? COR[p.cor] : null,
      de: p.de !== undefined && p.de >= 0 ? nomeCasa(p.de) : null,
      para: p.para !== undefined && p.para >= 0 ? nomeCasa(p.para) : null,
      carta: p.carta || null,
      pecas: expandirPecas(p.pc, p.hp),
      escudos: p.pc.filter((x) => x[2]).map((x) => nomeCasa(x[0])),
      muralhas: p.mu.map(nomeCasa),
      vida: { brancas: p.hp[0], pretas: p.hp[1] },
      fila: p.fila ? agruparFila(p.fila, p.pc) : null,
    })) : [];
    return {
      clashing: true,
      rodada: s.r,
      limite: LIMITE_RODADAS,
      vida: { brancas: s.hp.w, pretas: s.hp.b },
      vidaMax: VIDA_REI,
      energia: { brancas: s.en.w, pretas: s.en.b },
      energiaMax: ENERGIA_MAX,
      mao: { brancas: [...s.mao.w], pretas: [...s.mao.b] },
      pronto: { brancas: Boolean(s.plano.w), pretas: Boolean(s.plano.b) },
      muralhas: s.mu.map((m) => ({ casa: nomeCasa(m.i), resta: m.ate - s.r + 1 })),
      escudos,
      livres,
      // ordem prevista da próxima batalha (as peças invocadas agora entram na fila na hora)
      ordem: agruparFila(filaRestante(s, filaCombate(s), 0), s.tab.map((q, k) => q && [k, q.c + q.t])),
      anterior: s.ult ? { rodada: s.ult.r, passos } : null,
    };
  },

  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
  ],
  jogadaBot,
};

export const _interno = {
  set perigo(x) { PERIGO = x; },
  indice, nomeCasa, destinos, agir, resolver, validarPlano, avaliar, clonar, planoAleatorio, simular,
  corOposta, DE_COR,
};
