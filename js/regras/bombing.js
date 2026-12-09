/**
 * bombing.js — Bombing: os dois Reis num tabuleiro 9×9 cheio de paredes, caixas e bombas.
 *
 * ── Tabuleiro (gerado ao acaso a cada partida, sempre simétrico) ──────────
 *   Pilar  ⬛ nunca quebra e bloqueia tudo.
 *   Caixa  📦 bloqueia o Rei e o fogo; explode e às vezes esconde um power-up.
 *   Rei branco começa em a1, o preto em i9. O tabuleiro é girado 180° de um
 *   lado para o outro: as duas metades (e os power-ups escondidos) são iguais.
 *
 * ── A vez (por turnos, como no xadrez) ───────────────────────────────────
 *   Uma jogada é UMA destas:
 *    • andar 1 casa como o Rei do xadrez (8 direções) — ou ficar parado;
 *    • soltar uma bomba na casa onde está e, no mesmo lance, andar (ou ficar);
 *    • 🧤 Luva: arremessar uma bomba (a sua casa ou colada ao lado) 3 casas
 *      para a frente, por cima do que estiver no caminho.
 *   👟 Chute: andar em linha reta para cima de uma bomba a empurra até bater
 *   em algo; o Rei fica onde a bomba estava.
 *
 * ── Bombas ───────────────────────────────────────────────────────────────
 *   Pavio de 3 lances (contando os dois jogadores) depois do lance que a soltou.
 *   Explode em cruz com o alcance do dono (começa em 2): para no pilar, quebra
 *   a primeira caixa, destrói power-ups e detona outras bombas (reação em cadeia).
 *   Rei no fogo = derrota. Os dois no fogo = empate.
 *
 * ── Power-ups (escondidos nas caixas, 7 de cada lado) ────────────────────
 *   🔥 Fogo +1 alcance (até 6)   💣 Bomba +1 ao mesmo tempo (até 4)
 *   👟 Chute                      🧤 Luva
 *
 * ── Morte súbita ─────────────────────────────────────────────────────────
 *   A partir do lance 60 (contando os dois), a cada 6 lances a borda do
 *   tabuleiro vira muralha, de fora para dentro. Rei esmagado perde.
 *
 * ── Estado (imutável, vai inteiro pela rede) ─────────────────────────────
 *   g    81 casas (0 vazio, 1 pilar, 2 caixa)   oc  power-ups escondidos
 *   it   power-ups no chão                     bb  bombas [{n, i, d, f, t}]
 *   rei  {w, b} casa (-1 = caiu)               pw  poderes {w:{f,b,k,l}, b:{…}}
 *   vez  "w"|"b"   ply  lances jogados   anel  anéis já fechados   cq  caixas quebradas {w, b}
 *   nb   contador de ids de bomba        fx    efeitos do último lance (UI)
 *   hist notação   fim  resultado
 */

const N = 9;
const COLUNAS = "abcdefghi";
const COR = { w: "brancas", b: "pretas" };
const op = (c) => (c === "w" ? "b" : "w");
const col = (i) => i % N;
const lin = (i) => Math.floor(i / N);
const nomeCasa = (i) => `${COLUNAS[col(i)]}${lin(i) + 1}`;
function indice(casa) {
  if (typeof casa !== "string" || casa.length < 2) return -1;
  const c = COLUNAS.indexOf(casa[0]), l = Number(casa.slice(1)) - 1;
  return c < 0 || !Number.isInteger(l) || l < 0 || l >= N ? -1 : l * N + c;
}
function vizinha(i, dc, dl) {
  const c = col(i) + dc, l = lin(i) + dl;
  return c < 0 || l < 0 || c >= N || l >= N ? -1 : l * N + c;
}
const anelDe = (i) => Math.min(col(i), lin(i), N - 1 - col(i), N - 1 - lin(i));
const cheb = (a, b) => Math.max(Math.abs(col(a) - col(b)), Math.abs(lin(a) - lin(b)));

const VAZIO = 0, PILAR = 1, CAIXA = 2;
export const PAVIO = 4;          // meio-lances até explodir, contando o lance que soltou
const FOGO_INI = 2, FOGO_MAX = 6, BOMBAS_INI = 1, BOMBAS_MAX = 4;
export const MORTE_INICIO = 60, MORTE_PASSO = 6;
const ANEIS = 4;                 // 9×9: fecham os anéis 0..3, sobra só a casa do meio
const ITENS_LADO = ["fogo", "fogo", "fogo", "bomba", "bomba", "chute", "luva"];
const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIR8 = [...DIR4, [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ICONE_ITEM = { fogo: "🔥", bomba: "💣", chute: "👟", luva: "🧤" };

/* ------------------------------------------------------------ geração */

/** Cantinho de cada Rei sempre livre (para conseguir fugir da primeira bomba). */
const ZONA_BRANCA = [0, 1, 2, 9, 10, 18];
const ZONA = new Set([...ZONA_BRANCA, ...ZONA_BRANCA.map((i) => N * N - 1 - i)]);

function conectado(g) {
  const livres = [];
  for (let i = 0; i < N * N; i++) if (g[i] !== PILAR) livres.push(i);
  const visto = new Set([0]), fila = [0];
  while (fila.length) {
    const i = fila.pop();
    for (const [dc, dl] of DIR8) {
      const j = vizinha(i, dc, dl);
      if (j >= 0 && g[j] !== PILAR && !visto.has(j)) { visto.add(j); fila.push(j); }
    }
  }
  return visto.size === livres.length;
}

export function gerarTabuleiro(rand = Math.random) {
  for (let tentativa = 0; tentativa < 500; tentativa++) {
    const g = new Array(N * N).fill(VAZIO);
    const pares = [];
    for (let i = 0; i < N * N; i++) {
      const j = N * N - 1 - i;
      if (i > j) continue;
      if (ZONA.has(i)) continue;
      const r = rand();
      const v = r < 0.17 ? PILAR : r < 0.64 ? CAIXA : VAZIO;
      g[i] = g[j] = v;
      if (v === CAIXA && i !== j) pares.push(i);
    }
    if (pares.length < ITENS_LADO.length + 6 || !conectado(g)) continue;
    // Power-ups: o mesmo sorteio para os dois lados (casa i e sua gêmea girada).
    const oc = {};
    const escolhidos = [...pares].sort(() => rand() - 0.5).slice(0, ITENS_LADO.length);
    escolhidos.forEach((i, k) => { oc[i] = ITENS_LADO[k]; oc[N * N - 1 - i] = ITENS_LADO[k]; });
    return { g, oc };
  }
  throw new Error("Bombing: não consegui gerar o tabuleiro");
}

function estadoNovo({ g, oc }) {
  return {
    g, oc, it: {}, bb: [],
    rei: { w: 0, b: N * N - 1 },
    pw: { w: { f: FOGO_INI, b: BOMBAS_INI, k: false, l: false }, b: { f: FOGO_INI, b: BOMBAS_INI, k: false, l: false } },
    vez: "w", ply: 0, anel: 0, nb: 0, fx: null, hist: [], fim: null,
    cq: { w: 0, b: 0 },
  };
}

/* ------------------------------------------------------------ jogadas */

const bombaEm = (s, i) => s.bb.find((b) => b.i === i);
const temRei = (s, i) => s.rei.w === i || s.rei.b === i;
/** Casa onde uma bomba pode parar (chute/arremesso): nada no caminho. */
const livreParaBomba = (s, i) => i >= 0 && s.g[i] === VAZIO && !bombaEm(s, i) && !temRei(s, i) && !s.it[i];

/**
 * Ações do lado da vez:
 *   { tipo:"mover", para, bomba, chute?:{de,para} }  (para === casa do Rei → ficou parado)
 *   { tipo:"arremesso", de, para }                    (de = bomba, para = onde cai)
 */
function acoes(s) {
  if (s.fim) return [];
  const v = s.vez, k = s.rei[v], pw = s.pw[v];
  if (k < 0) return [];
  const lista = [];
  const podeSoltar = !bombaEm(s, k) && s.bb.filter((b) => b.d === v).length < pw.b;
  const add = (a) => { lista.push({ ...a, bomba: false }); if (podeSoltar) lista.push({ ...a, bomba: true }); };

  add({ tipo: "mover", para: k });
  for (const [dc, dl] of DIR8) {
    const t = vizinha(k, dc, dl);
    if (t < 0 || s.g[t] !== VAZIO || temRei(s, t)) continue;
    const b = bombaEm(s, t);
    if (!b) { add({ tipo: "mover", para: t }); continue; }
    if (!pw.k || (dc && dl)) continue;
    // Chute: a bomba desliza até a próxima casa ocupada.
    let fim = t;
    for (let p = vizinha(fim, dc, dl); livreParaBomba(s, p); p = vizinha(p, dc, dl)) fim = p;
    if (fim !== t) add({ tipo: "mover", para: t, chute: { de: t, para: fim } });
  }
  if (pw.l) {
    for (const [dc, dl] of DIR4) {
      // A bomba debaixo do Rei pode ir para qualquer lado; a do lado, só "para a frente".
      for (const origem of [k, vizinha(k, dc, dl)]) {
        if (origem < 0 || !bombaEm(s, origem)) continue;
        let p = origem, dist = 0, cai = -1;
        while (true) {
          p = vizinha(p, dc, dl);
          if (p < 0) break;
          if (++dist >= 3 && livreParaBomba(s, p)) { cai = p; break; }
        }
        if (cai >= 0 && !lista.some((a) => a.tipo === "arremesso" && a.de === origem && a.para === cai)) {
          lista.push({ tipo: "arremesso", de: origem, para: cai });
        }
      }
    }
  }
  return lista;
}

function clonar(s, completo) {
  return {
    g: s.g.slice(), oc: completo ? { ...s.oc } : s.oc, it: { ...s.it },
    bb: s.bb.map((b) => ({ ...b })), rei: { ...s.rei },
    pw: { w: { ...s.pw.w }, b: { ...s.pw.b } },
    vez: s.vez, ply: s.ply, anel: s.anel, nb: s.nb, fx: null, hist: s.hist, fim: s.fim,
    cq: { ...s.cq },
  };
}

/** Detona as bombas com pavio no fim (e as que o fogo pegar, em cadeia). */
function explodir(s, fx) {
  const fila = s.bb.filter((b) => b.t <= 0);
  if (!fila.length) return;
  const explodidas = new Set(), fogo = new Set(), caixas = new Map(); // caixa → quem quebrou
  while (fila.length) {
    const b = fila.pop();
    if (explodidas.has(b)) continue;
    explodidas.add(b);
    fogo.add(b.i);
    for (const [dc, dl] of DIR4) {
      let p = b.i;
      for (let r = 1; r <= b.f; r++) {
        p = vizinha(p, dc, dl);
        if (p < 0 || s.g[p] === PILAR) break;
        if (s.g[p] === CAIXA) { if (!caixas.has(p)) caixas.set(p, b.d); break; }
        fogo.add(p);
        const outra = s.bb.find((o) => o.i === p && !explodidas.has(o));
        if (outra) fila.push(outra);
        if (s.it[p]) { delete s.it[p]; break; }
      }
    }
  }
  s.bb = s.bb.filter((b) => !explodidas.has(b));
  for (const [c, dono] of caixas) {
    s.g[c] = VAZIO;
    s.cq[dono]++;
    const item = s.oc[c];
    if (item) {
      s.it[c] = item;
      if (fx) delete s.oc[c];
      if (fx) fx.itens.push(c);
    }
  }
  for (const v of ["w", "b"]) {
    if (s.rei[v] >= 0 && fogo.has(s.rei[v])) { if (fx) fx.mortos.push(s.rei[v]); s.rei[v] = -1; s.mortos.push(v); }
  }
  if (fx) { fx.fogo = [...fogo]; fx.caixas = [...caixas.keys()]; fx.explosoes = [...explodidas].map((b) => b.i); }
}

/** Morte súbita: o anel `k` vira muralha (bombas e power-ups nele somem; Rei nele é esmagado). */
function fecharAnel(s, k, fx) {
  const casas = [];
  for (let i = 0; i < N * N; i++) {
    if (anelDe(i) !== k) continue;
    casas.push(i);
    s.g[i] = PILAR;
    delete s.it[i];
    if (s.oc[i]) delete s.oc[i]; // (na busca do bot oc é sempre vazio, então nunca mexe no original)
  }
  const set = new Set(casas);
  s.bb = s.bb.filter((b) => !set.has(b.i));
  for (const v of ["w", "b"]) {
    if (s.rei[v] >= 0 && set.has(s.rei[v])) { if (fx) fx.mortos.push(s.rei[v]); s.rei[v] = -1; s.mortos.push(v); s.esmagou = true; }
  }
  if (fx) fx.anel = casas;
}

/** Aplica uma ação. `completo` = jogo de verdade (notação e efeitos); falso = busca do bot. */
function transicao(est, a, completo = true) {
  const s = clonar(est, completo);
  const v = s.vez;
  const fx = completo ? { fogo: [], caixas: [], itens: [], mortos: [], explosoes: [], anel: [], plantou: -1, chute: null, arremesso: null, coletou: null } : null;
  s.mortos = [];
  s.esmagou = false;
  let san;
  const k = s.rei[v];
  if (a.tipo === "arremesso") {
    bombaEm(s, a.de).i = a.para;
    if (fx) fx.arremesso = { de: a.de, para: a.para };
    san = `🧤${nomeCasa(a.para)}`;
  } else {
    if (a.bomba) { s.bb.push({ n: ++s.nb, i: k, d: v, f: s.pw[v].f, t: PAVIO }); if (fx) fx.plantou = k; }
    if (a.chute) { bombaEm(s, a.chute.de).i = a.chute.para; if (fx) fx.chute = a.chute; }
    s.rei[v] = a.para;
    const item = s.it[a.para];
    if (item) {
      delete s.it[a.para];
      const pw = s.pw[v];
      if (item === "fogo") pw.f = Math.min(FOGO_MAX, pw.f + 1);
      else if (item === "bomba") pw.b = Math.min(BOMBAS_MAX, pw.b + 1);
      else if (item === "chute") pw.k = true;
      else pw.l = true;
      if (fx) fx.coletou = { i: a.para, tipo: item };
    }
    san = `${a.bomba ? "💣" : ""}${a.chute ? "👟" : ""}K${a.para === k ? "—" : nomeCasa(a.para)}${item ? ICONE_ITEM[item] : ""}`;
  }
  for (const b of s.bb) b.t--;
  explodir(s, fx);
  s.ply++;
  if (s.ply >= MORTE_INICIO && (s.ply - MORTE_INICIO) % MORTE_PASSO === 0 && s.anel < ANEIS) {
    fecharAnel(s, s.anel, fx);
    s.anel++;
  }
  if (s.mortos.length === 2) s.fim = { tipo: "explosaoDupla", vencedor: null };
  else if (s.mortos.length === 1) s.fim = { tipo: s.esmagou ? "esmagado" : "explodido", vencedor: COR[op(s.mortos[0])] };
  delete s.mortos;
  delete s.esmagou;
  s.vez = op(v);
  if (completo) {
    if (fx.explosoes.length) san += "💥";
    if (fx.anel.length) san += "⬛";
    if (s.fim?.vencedor) san += "#";
    s.hist = [...s.hist, san];
    s.fx = fx;
  }
  return { s, san };
}

/* ------------------------------------------------------------ perigo (UI e bot) */

/**
 * Quando cada bomba explode de verdade (pavio ou cadeia) e que casas cada uma pega.
 * Ignora caixas que quebrariam no caminho. → Map casa → menor pavio que a atinge.
 */
function mapaPerigo(s) {
  const bombas = s.bb.map((b) => ({ ...b, cruz: cruz(s, b) }));
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const b of bombas) {
      for (const o of bombas) {
        if (o !== b && o.t > b.t && b.cruz.includes(o.i)) { o.t = b.t; mudou = true; }
      }
    }
  }
  const perigo = new Map();
  for (const b of bombas) for (const c of b.cruz) perigo.set(c, Math.min(perigo.get(c) ?? Infinity, b.t));
  return perigo;
}

function cruz(s, b) {
  const casas = [b.i];
  for (const [dc, dl] of DIR4) {
    let p = b.i;
    for (let r = 1; r <= b.f; r++) {
      p = vizinha(p, dc, dl);
      if (p < 0 || s.g[p] !== VAZIO) break;
      casas.push(p);
      if (s.it[p]) break;
    }
  }
  return casas;
}

/**
 * Quantas casas seguras o Rei de `v` ainda alcança depois que as bombas de
 * agora explodirem (0 = não tem fuga). Simula os meio-lances: o Rei anda só
 * nos lances dele, e as casas que explodem no fim de cada lance saem da lista.
 */
function fuga(s, v, perigo) {
  const k = s.rei[v];
  if (k < 0) return 0;
  let max = 0;
  for (const t of perigo.values()) if (t > max) max = t;
  const outro = s.rei[op(v)];
  let pos = new Set([k]);
  for (let p = 0; p < max; p++) {
    const meu = (p % 2 === 0) === (s.vez === v);
    if (meu) {
      const nova = new Set(pos);
      for (const c of pos) {
        for (const [dc, dl] of DIR8) {
          const t = vizinha(c, dc, dl);
          if (t >= 0 && s.g[t] === VAZIO && t !== outro && !bombaEm(s, t)) nova.add(t);
        }
      }
      pos = nova;
    }
    for (const c of [...pos]) if (perigo.get(c) === p + 1) pos.delete(c);
    if (!pos.size) return 0;
  }
  return pos.size;
}

function liberdade(s, i, outro) {
  let n = 0;
  for (const [dc, dl] of DIR8) {
    const t = vizinha(i, dc, dl);
    if (t >= 0 && s.g[t] === VAZIO && t !== outro && !bombaEm(s, t)) n++;
  }
  return n;
}

/** Quantas caixas as bombas de `v` vão quebrar. */
function caixasNaMira(s, v) {
  const alvo = new Set();
  for (const b of s.bb) {
    if (b.d !== v) continue;
    for (const [dc, dl] of DIR4) {
      let p = b.i;
      for (let r = 1; r <= b.f; r++) {
        p = vizinha(p, dc, dl);
        if (p < 0 || s.g[p] === PILAR) break;
        if (s.g[p] === CAIXA) { alvo.add(p); break; }
      }
    }
  }
  return alvo.size;
}

/**
 * Casa boa para quebrar caixa: colada (em linha reta) numa caixa e com uma
 * diagonal livre para fugir da própria bomba no mesmo lance.
 */
function pontoDeAtaque(s, i) {
  let caixa = false;
  for (const [dc, dl] of DIR4) { const j = vizinha(i, dc, dl); if (j >= 0 && s.g[j] === CAIXA) { caixa = true; break; } }
  if (!caixa) return false;
  for (const [dc, dl] of DIR8.slice(4)) {
    const j = vizinha(i, dc, dl);
    if (j >= 0 && s.g[j] === VAZIO && !bombaEm(s, j) && !temRei(s, j)) return true;
  }
  return false;
}

/** Passos de Rei (contornando paredes e bombas) até a primeira casa que satisfaz `alvo`; 20 = não dá. */
function passosAte(s, k, outro, alvo) {
  if (alvo(k)) return 0;
  const dist = new Int8Array(N * N).fill(-1);
  dist[k] = 0;
  const fila = [k];
  for (let h = 0; h < fila.length; h++) {
    const c = fila[h];
    for (const [dc, dl] of DIR8) {
      const t = vizinha(c, dc, dl);
      if (t < 0 || dist[t] >= 0 || s.g[t] !== VAZIO || t === outro || bombaEm(s, t)) continue;
      dist[t] = dist[c] + 1;
      if (alvo(t)) return dist[t];
      fila.push(t);
    }
  }
  return 20;
}

/** Casas em volta do Rei de `v` que as bombas do outro lado vão queimar. */
function pressao(s, v, perigo) {
  const k = s.rei[v];
  let n = 0;
  for (const [dc, dl] of [[0, 0], ...DIR8]) {
    const t = vizinha(k, dc, dl);
    if (t >= 0 && perigo.has(t) && s.bb.some((b) => b.d !== v && cruz(s, b).includes(t))) n++;
  }
  return n;
}

const GANHO = 100000;

/** Nota do ponto de vista de quem tem a vez. */
function avaliar(s) {
  const me = s.vez, ot = op(me);
  const perigo = mapaPerigo(s);
  const fm = fuga(s, me, perigo), fo = fuga(s, ot, perigo);
  let nota = 0;
  if (fm === 0) nota -= 4000;
  if (fo === 0) nota += 4000;
  nota += (Math.min(fm, 4) - Math.min(fo, 4)) * 5;
  const poder = (p) => (p.f - FOGO_INI) * 14 + (p.b - BOMBAS_INI) * 22 + (p.k ? 18 : 0) + (p.l ? 26 : 0);
  nota += poder(s.pw[me]) - poder(s.pw[ot]);
  const km = s.rei[me], ko = s.rei[ot];
  nota += (liberdade(s, km, ko) - liberdade(s, ko, km)) * 4;
  // Power-ups no chão: chegar perto vale.
  for (const [c, _] of Object.entries(s.it)) {
    const i = +c;
    nota += (cheb(ko, i) - cheb(km, i)) * 3;
  }
  // Morte súbita chegando: fugir para o miolo.
  if (s.ply >= MORTE_INICIO - 10) {
    const prox = s.anel;
    nota += (anelDe(km) - anelDe(ko)) * 30;
    if (anelDe(km) <= prox) nota -= 600;
    if (anelDe(ko) <= prox) nota += 600;
  }
  // Caçar power-ups: bomba mirando caixa vale, e chegar perto de onde dá para quebrar caixa também.
  // (as já quebradas continuam valendo: senão, depois da explosão, a busca "esquece" o ganho)
  nota += (caixasNaMira(s, me) + s.cq[me] - caixasNaMira(s, ot) - s.cq[ot]) * 20;
  const ataque = (i) => pontoDeAtaque(s, i);
  nota += (Math.min(passosAte(s, ko, km, ataque), 10) - Math.min(passosAte(s, km, ko, ataque), 10)) * 4;
  // Pressão: minhas bombas cercando o Rei dele.
  nota += (pressao(s, ot, perigo) - pressao(s, me, perigo)) * 9;
  // Agressividade leve: quem está mais forte quer chegar perto.
  if (poder(s.pw[me]) > poder(s.pw[ot])) nota -= cheb(km, ko) * 2;
  return nota;
}

/**
 * Só na hora de escolher (raiz): sem caixa ao alcance, o bot vai atrás do outro Rei
 * em vez de ficar parado. (Na busca isso não entra: os dois "quererem chegar perto"
 * não cabe numa nota de soma zero.)
 */
function caca(s, v) {
  const k = s.rei[v], o = s.rei[op(v)];
  if (k < 0 || o < 0 || s.fim) return 0;
  if (passosAte(s, k, o, (i) => pontoDeAtaque(s, i)) < 20) return 0;
  return -Math.min(passosAte(s, k, -1, (i) => cheb(i, o) <= 1), 12) * 6;
}

class TempoEsgotado extends Error {}
let prazo = Infinity;
let nos = 0;

function negamax(s, prof, alfa, beta) {
  if (s.fim) {
    if (!s.fim.vencedor) return 0;
    return s.fim.vencedor === COR[s.vez] ? GANHO + prof : -GANHO - prof;
  }
  if (prof === 0) return avaliar(s);
  if ((++nos & 255) === 0 && Date.now() > prazo) throw new TempoEsgotado();
  let melhor = -Infinity;
  for (const a of acoes(s)) {
    const v = -negamax(transicao(s, a, false).s, prof - 1, -beta, -alfa);
    if (v > melhor) melhor = v;
    if (v > alfa) alfa = v;
    if (alfa >= beta) break;
  }
  return melhor;
}

/* ------------------------------------------------------------ contrato */

function jogadaDe(s, a) {
  if (a.tipo === "arremesso") return { de: nomeCasa(s.rei[s.vez]), para: nomeCasa(a.para), arremesso: nomeCasa(a.de) };
  return { de: nomeCasa(s.rei[s.vez]), para: nomeCasa(a.para), ...(a.bomba ? { bomba: true } : {}) };
}

function acharAcao(s, jogada) {
  if (!jogada || indice(jogada.de) !== s.rei[s.vez]) return null;
  const para = indice(jogada.para);
  if (jogada.arremesso) {
    const de = indice(jogada.arremesso);
    return acoes(s).find((a) => a.tipo === "arremesso" && a.de === de && a.para === para) || null;
  }
  return acoes(s).find((a) => a.tipo === "mover" && a.para === para && a.bomba === Boolean(jogada.bomba)) || null;
}

export const Bombing = {
  info: { id: "bombing", nome: "Bombing", colunas: N, linhas: N },
  bombing: true,

  estadoInicial() { return estadoNovo(gerarTabuleiro()); },

  jogadasLegais(estado, casa) {
    if (estado.fim || indice(casa) !== estado.rei[estado.vez]) return [];
    return acoes(estado).map((a) => {
      const jogada = jogadaDe(estado, a);
      const tipo = a.tipo === "arremesso" ? "arremesso" : a.para === estado.rei[estado.vez] ? "ficar" : a.chute ? "chute" : "mover";
      return { de: casa, para: jogada.para, captura: false, promocao: false, bomba: a.bomba || false, tipo, jogada };
    });
  },

  aplicar(estado, jogada) {
    if (estado.fim) return { erro: "A partida já terminou" };
    const a = acharAcao(estado, jogada);
    if (!a) return { erro: "Jogada inválida" };
    const { s, san } = transicao(estado, a, true);
    const de = a.tipo === "arremesso" ? nomeCasa(a.de) : jogada.de;
    return { estado: s, lance: { de, para: jogada.para, san, captura: Boolean(s.fx.mortos.length), ...(a.tipo === "arremesso" ? { semDeslize: true } : {}) } };
  },

  resultado(estado) { return estado.fim; },
  serializar(estado) { return JSON.stringify(estado); },
  desserializar(texto) { return JSON.parse(texto); },

  pecas(estado) {
    const m = {};
    for (const v of ["w", "b"]) if (estado.rei[v] >= 0) m[nomeCasa(estado.rei[v])] = { cor: COR[v], tipo: "k" };
    return m;
  },
  vezDe(estado) { return COR[estado.vez]; },
  casaEmXeque() { return null; },
  historico(estado) { return estado.hist; },
  temMaterialParaMate() { return true; },

  /** Tudo o que a UI desenha por cima das casas (os power-ups escondidos NÃO vão). */
  extras(estado) {
    const s = estado;
    const perigo = mapaPerigo(s);
    const nomes = (l) => l.map(nomeCasa);
    const proximo = s.anel < ANEIS
      ? Math.max(0, MORTE_INICIO + s.anel * MORTE_PASSO - s.ply)
      : null;
    return {
      bombing: true,
      ply: s.ply,
      pilares: nomes(s.g.flatMap((v, i) => (v === PILAR ? [i] : []))),
      caixas: nomes(s.g.flatMap((v, i) => (v === CAIXA ? [i] : []))),
      itens: Object.entries(s.it).map(([i, tipo]) => ({ casa: nomeCasa(+i), tipo })),
      bombas: s.bb.map((b) => ({ id: b.n, casa: nomeCasa(b.i), cor: COR[b.d], t: b.t, fogo: b.f })),
      perigo: [...perigo].map(([i, t]) => ({ casa: nomeCasa(i), t })),
      poderes: {
        brancas: { fogo: s.pw.w.f, bombas: s.pw.w.b, chute: s.pw.w.k, luva: s.pw.w.l, ativas: s.bb.filter((b) => b.d === "w").length },
        pretas: { fogo: s.pw.b.f, bombas: s.pw.b.b, chute: s.pw.b.k, luva: s.pw.b.l, ativas: s.bb.filter((b) => b.d === "b").length },
      },
      morte: {
        fechados: s.anel,
        em: proximo,
        anel: proximo !== null && proximo <= MORTE_PASSO ? nomes([...Array(N * N).keys()].filter((i) => anelDe(i) === s.anel)) : [],
      },
      fx: s.fx && {
        fogo: nomes(s.fx.fogo), caixas: nomes(s.fx.caixas), itens: nomes(s.fx.itens), mortos: nomes(s.fx.mortos),
        explosoes: nomes(s.fx.explosoes), anel: nomes(s.fx.anel),
        plantou: s.fx.plantou >= 0 ? nomeCasa(s.fx.plantou) : null,
        coletou: s.fx.coletou && { casa: nomeCasa(s.fx.coletou.i), tipo: s.fx.coletou.tipo },
      },
    };
  },

  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
  ],

  async jogadaBot(estado, nivel = "medio") {
    // O bot não sabe o que tem dentro das caixas.
    const s0 = { ...estado, oc: {} };
    const lista = acoes(s0);
    if (!lista.length) return null;
    const max = { facil: 1, medio: 2, dificil: 5 }[nivel] ?? 2;
    const ruido = { facil: 60, medio: 12, dificil: 2 }[nivel] ?? 12;
    let melhor = lista[0];
    prazo = Date.now() + 900;
    nos = 0;
    try {
      for (let prof = 1; prof <= max; prof++) {
        let melhorAqui = null, nota = -Infinity;
        for (const a of lista) {
          const prox = transicao(s0, a, false).s;
          const v = -negamax(prox, prof - 1, -Infinity, Infinity) + Math.random() * ruido + caca(prox, s0.vez);
          if (v > nota) { nota = v; melhorAqui = a; }
        }
        melhor = melhorAqui;
      }
    } catch (e) {
      if (!(e instanceof TempoEsgotado)) throw e;
    } finally {
      prazo = Infinity;
    }
    return jogadaDe(s0, melhor);
  },
};

/** Só para os testes: monta um estado à mão. */
export function estadoDeTeste({ g = null, rei = { w: 0, b: N * N - 1 }, bb = [], it = {}, oc = {}, pw = {}, vez = "w", ply = 0, anel = 0 } = {}) {
  const base = estadoNovo({ g: [], oc: {} });
  return {
    ...base,
    g: g ?? new Array(N * N).fill(VAZIO), oc, it, rei, vez, ply, anel,
    bb: bb.map((b, k) => ({ n: k + 1, d: "w", f: FOGO_INI, t: PAVIO, ...b })),
    nb: bb.length,
    pw: { w: { ...base.pw.w, ...(pw.w || {}) }, b: { ...base.pw.b, ...(pw.b || {}) } },
  };
}
export const _interno = { indice, nomeCasa, acoes, transicao, mapaPerigo, fuga, avaliar, negamax, caca, PILAR, CAIXA, VAZIO };
