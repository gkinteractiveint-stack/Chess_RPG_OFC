/**
 * gigante.js — Xadrez Gigante 10×10: tabuleiro maior e três peças novas.
 *
 * ── Peças novas ──────────────────────────────────────────────────────────
 *   a  Arcebispo  anda como bispo OU cavalo
 *   c  Chanceler  anda como torre OU cavalo
 *   d  Dragão     anda 1 casa como o rei OU salta exatamente 2 casas em
 *                 linha reta ou diagonal, pulando por cima do que estiver no meio
 *
 * ── Posição inicial (colunas a–j, fileiras 1–10) ─────────────────────────
 *   10  t c b A D R Ch b c t        (espelho das brancas)
 *    9  Dr p p p p p p p p Dr
 *    2  Dr p p p p p p p p Dr
 *    1  T  C B A D R Ch B C T       → "rnbaqkcbnr", dragões em a2 e j2
 *
 * ── Regras ───────────────────────────────────────────────────────────────
 *  • Xeque, xeque-mate e afogamento como no clássico.
 *  • Peão: 1 casa (ou 2 da fileira inicial), en passant, promove na última
 *    fileira em qualquer peça (menos rei).
 *  • Roque: o rei anda 2 casas para o lado da torre e a torre pula para o
 *    lado dele (caminho livre, rei sem xeque e sem passar por casa atacada).
 *  • Empates: afogamento, só reis, 50 lances sem captura nem lance de peão.
 *
 * ── Estado (imutável, vai inteiro pela rede) ─────────────────────────────
 *   tab 100 casas (a1=0, j1=9, a2=10 … j10=99)   vez "w"|"b"   roque "KQkq"
 *   ep  casa | null    meio  meio-lances sem captura/peão    hist  notação
 */

const N = 10;
const COLUNAS = "abcdefghij";
const COR = { w: "brancas", b: "pretas" };
const LETRA = { brancas: "w", pretas: "b" };
const op = (c) => (c === "w" ? "b" : "w");
const col = (i) => i % N;
const lin = (i) => Math.floor(i / N);
const nomeCasa = (i) => `${COLUNAS[col(i)]}${lin(i) + 1}`;
function indice(casa) {
  if (typeof casa !== "string" || casa.length < 2) return -1;
  const c = COLUNAS.indexOf(casa[0]), l = Number(casa.slice(1)) - 1;
  return c < 0 || !Number.isInteger(l) || l < 0 || l >= N ? -1 : l * N + c;
}

const CAVALO = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const ORTO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const TODAS = [...ORTO, ...DIAG];
const SALTO2 = TODAS.map(([x, y]) => [2 * x, 2 * y]);
const FILEIRA = "rnbaqkcbnr";
const PROMOCOES = ["q", "c", "a", "r", "d", "b", "n"];
/** Letra no histórico ("Ch" e "Dr" para não confundir com Cavalo e Dama). */
const NOTACAO = { a: "A", c: "Ch", d: "Dr" };
const letraDe = (t) => NOTACAO[t] || t.toUpperCase();
export const VALOR_GIGANTE = { p: 1, n: 3, b: 3, d: 4, r: 5, a: 7, c: 8, q: 9, k: 0 };

function passo(i, df, dr) {
  const c = col(i) + df, l = lin(i) + dr;
  return c < 0 || c >= N || l < 0 || l >= N ? -1 : l * N + c;
}

/** O que cada peça faz: saltos (cavalo/dragão), deslizes (torre/bispo) e passos de rei. */
const MOVIMENTO = {
  n: { saltos: CAVALO },
  b: { raios: DIAG },
  r: { raios: ORTO },
  q: { raios: TODAS },
  a: { raios: DIAG, saltos: CAVALO },
  c: { raios: ORTO, saltos: CAVALO },
  d: { saltos: [...TODAS, ...SALTO2] },
  k: { saltos: TODAS },
};

/* ---------------------------------------------------------- ataque e lances */

/** A casa `alvo` é atacada por alguma peça de `por`? */
function atacada(tab, alvo, por) {
  // peões
  const dir = por === "w" ? -1 : 1; // de onde viria o peão atacante
  for (const df of [-1, 1]) {
    const j = passo(alvo, df, dir);
    if (j >= 0 && tab[j] === `${por}p`) return true;
  }
  for (const [df, dr] of CAVALO) {
    const j = passo(alvo, df, dr);
    if (j >= 0 && tab[j]?.[0] === por && "nac".includes(tab[j][1])) return true;
  }
  for (const [df, dr] of TODAS) {
    const j = passo(alvo, df, dr);
    if (j >= 0 && tab[j]?.[0] === por && "kd".includes(tab[j][1])) return true;
  }
  for (const [df, dr] of SALTO2) {
    const j = passo(alvo, df, dr);
    if (j >= 0 && tab[j] === `${por}d`) return true;
  }
  for (const [df, dr] of ORTO) {
    let j = alvo;
    while ((j = passo(j, df, dr)) >= 0) {
      const p = tab[j];
      if (!p) continue;
      if (p[0] === por && "rqc".includes(p[1])) return true;
      break;
    }
  }
  for (const [df, dr] of DIAG) {
    let j = alvo;
    while ((j = passo(j, df, dr)) >= 0) {
      const p = tab[j];
      if (!p) continue;
      if (p[0] === por && "bqa".includes(p[1])) return true;
      break;
    }
  }
  return false;
}

function emXeque(tab, cor) {
  const rei = tab.indexOf(`${cor}k`);
  return rei >= 0 && atacada(tab, rei, op(cor));
}

/** Lances possíveis de `cor` sem olhar o próprio rei. */
function pseudo(est, cor, comRoque = true) {
  const { tab } = est;
  const lista = [];
  for (let i = 0; i < N * N; i++) {
    const p = tab[i];
    if (!p || p[0] !== cor) continue;
    const t = p[1];
    if (t === "p") {
      const dir = cor === "w" ? 1 : -1;
      const ultima = cor === "w" ? N - 1 : 0;
      const promo = (j) => (lin(j) === ultima ? { promocao: true } : null);
      const f1 = passo(i, 0, dir);
      if (f1 >= 0 && !tab[f1]) {
        lista.push({ de: i, para: f1, ...promo(f1) });
        if (lin(i) === (cor === "w" ? 1 : N - 2)) {
          const f2 = passo(f1, 0, dir);
          if (f2 >= 0 && !tab[f2]) lista.push({ de: i, para: f2, duplo: true });
        }
      }
      for (const df of [-1, 1]) {
        const j = passo(i, df, dir);
        if (j < 0) continue;
        if (tab[j] && tab[j][0] !== cor) lista.push({ de: i, para: j, captura: true, ...promo(j) });
        else if (!tab[j] && j === est.ep && tab[lin(i) * N + col(j)] === `${op(cor)}p`) {
          lista.push({ de: i, para: j, captura: true, ep: true });
        }
      }
      continue;
    }
    const mv = MOVIMENTO[t];
    for (const [df, dr] of mv.saltos || []) {
      const j = passo(i, df, dr);
      if (j < 0) continue;
      if (!tab[j]) lista.push({ de: i, para: j });
      else if (tab[j][0] !== cor) lista.push({ de: i, para: j, captura: true });
    }
    for (const [df, dr] of mv.raios || []) {
      let j = i;
      while ((j = passo(j, df, dr)) >= 0) {
        if (!tab[j]) { lista.push({ de: i, para: j }); continue; }
        if (tab[j][0] !== cor) lista.push({ de: i, para: j, captura: true });
        break;
      }
    }
    if (t === "k" && comRoque) roques(est, i, cor, lista);
  }
  return lista;
}

function roques(est, i, cor, lista) {
  const { tab, roque } = est;
  const base = cor === "w" ? 0 : N * (N - 1);
  if (i !== base + 5 || !roque) return;
  const inimigo = op(cor);
  const ok = (vazias, seguras) =>
    vazias.every((k) => !tab[base + k]) && !atacada(tab, i, inimigo) && seguras.every((k) => !atacada(tab, base + k, inimigo));
  if (roque.includes(cor === "w" ? "K" : "k") && tab[base + 9] === `${cor}r` && ok([6, 7, 8], [6, 7])) {
    lista.push({ de: i, para: base + 7, roque: "K" });
  }
  if (roque.includes(cor === "w" ? "Q" : "q") && tab[base] === `${cor}r` && ok([1, 2, 3, 4], [4, 3])) {
    lista.push({ de: i, para: base + 3, roque: "Q" });
  }
}

/** Faz o lance m. Devolve os campos novos do estado. */
function transicao(est, m, promocao) {
  const tab = est.tab.slice();
  const p = tab[m.de];
  const cor = p[0];
  const vitima = m.ep ? lin(m.de) * N + col(m.para) : m.para;
  const capturada = tab[vitima];
  if (m.ep) tab[vitima] = null;
  tab[m.para] = m.promocao ? `${cor}${PROMOCOES.includes(promocao) ? promocao : "q"}` : p;
  tab[m.de] = null;
  if (m.roque) {
    const base = cor === "w" ? 0 : N * (N - 1);
    const [de, para] = m.roque === "K" ? [base + 9, base + 6] : [base, base + 4];
    tab[para] = tab[de];
    tab[de] = null;
  }
  let roque = est.roque;
  if (roque) {
    const tira = (casa, letras) => { if (m.de === casa || m.para === casa) for (const l of letras) roque = roque.replace(l, ""); };
    const topo = N * (N - 1);
    tira(5, "KQ"); tira(9, "K"); tira(0, "Q");
    tira(topo + 5, "kq"); tira(topo + 9, "k"); tira(topo, "q");
  }
  return {
    tab, roque, ep: m.duplo ? (m.de + m.para) / 2 : null, vez: op(est.vez),
    meio: p[1] === "p" || capturada ? 0 : (est.meio || 0) + 1, capturada,
  };
}

const cache = new WeakMap();
function legais(est) {
  if (cache.has(est)) return cache.get(est);
  const cor = est.vez;
  const lista = pseudo(est, cor).filter((m) => !emXeque(transicao(est, m).tab, cor));
  cache.set(est, lista);
  return lista;
}

/* ---------------------------------------------------------- bot */

const CENTRO = (N - 1) / 2;
function avaliar(tab, cor) {
  let v = 0;
  for (let i = 0; i < N * N; i++) {
    const p = tab[i];
    if (!p) continue;
    const c = col(i), l = lin(i);
    let x = VALOR_GIGANTE[p[1]];
    if (p[1] === "k") x += (p[0] === "w" ? -l : l - (N - 1)) * 0.06;
    else x += (CENTRO - Math.abs(CENTRO - c)) * 0.035 + (CENTRO - Math.abs(CENTRO - l)) * 0.025;
    if (p[1] === "p") x += (p[0] === "w" ? l - 1 : N - 2 - l) * 0.05;
    v += p[0] === cor ? x : -x;
  }
  return v;
}

const MATE = 1e5;
let prazo = Infinity; // o bot para de aprofundar quando o tempo acaba
class TempoEsgotado extends Error {}
const ordem = (tab) => (a, b) => (b.captura ? 10 * VALOR_GIGANTE[tab[b.para]?.[1] || "p"] - VALOR_GIGANTE[tab[b.de][1]] : -99)
  - (a.captura ? 10 * VALOR_GIGANTE[tab[a.para]?.[1] || "p"] - VALOR_GIGANTE[tab[a.de][1]] : -99);

/** Busca com lances "possíveis": se o rei de quem joga sumiu, perdeu. */
function negamax(no, prof, alfa, beta) {
  if (!no.tab.includes(`${no.vez}k`)) return -MATE - prof;
  if (prof === 0) return avaliar(no.tab, no.vez);
  if (prof >= 2 && Date.now() > prazo) throw new TempoEsgotado();
  const lista = pseudo(no, no.vez, false).sort(ordem(no.tab));
  if (!lista.length) return 0;
  let melhor = -Infinity;
  for (const m of lista) {
    const v = -negamax(transicao(no, m), prof - 1, -beta, -alfa);
    if (v > melhor) melhor = v;
    if (v > alfa) alfa = v;
    if (alfa >= beta) break;
  }
  return melhor;
}

/* ================================================================ interface */

function mapa(tab) {
  const r = {};
  tab.forEach((p, i) => { if (p) r[nomeCasa(i)] = { cor: COR[p[0]], tipo: p[1] }; });
  return r;
}

export const Gigante = {
  info: { id: "gigante", nome: "Gigante 10×10", colunas: N, linhas: N },
  gigante: true, // a UI mostra as regras e as peças novas

  estadoInicial() {
    const tab = Array(N * N).fill(null);
    for (let c = 0; c < N; c++) {
      tab[c] = `w${FILEIRA[c]}`;
      tab[N * (N - 1) + c] = `b${FILEIRA[c]}`;
      const ponta = c === 0 || c === N - 1;
      tab[N + c] = ponta ? "wd" : "wp";
      tab[N * (N - 2) + c] = ponta ? "bd" : "bp";
    }
    return Object.freeze({ v: 1, tab, vez: "w", roque: "KQkq", ep: null, meio: 0, hist: [] });
  },

  jogadasLegais(estado, casa) {
    const i = indice(casa);
    if (i < 0) return [];
    return legais(estado).filter((m) => m.de === i).map((m) => ({
      de: casa, para: nomeCasa(m.para), captura: Boolean(m.captura), promocao: Boolean(m.promocao),
      opcoesPromocao: m.promocao ? PROMOCOES : undefined,
    }));
  },

  aplicar(estado, jogada) {
    if (!jogada?.de || !jogada?.para) return { erro: "Jogada malformada" };
    const de = indice(jogada.de), para = indice(jogada.para);
    const m = legais(estado).find((x) => x.de === de && x.para === para);
    if (!m) return { erro: "Jogada ilegal" };
    const peca = estado.tab[de];
    const promocao = m.promocao ? (PROMOCOES.includes(jogada.promocao) ? jogada.promocao : "q") : undefined;
    const t = transicao(estado, m, promocao);
    let san;
    if (m.roque) san = m.roque === "K" ? "O-O" : "O-O-O";
    else {
      const letra = peca[1] === "p" ? (m.captura ? COLUNAS[col(de)] : "") : letraDe(peca[1]);
      // desambiguação: outra peça igual também podia ir para a mesma casa
      let qual = "";
      if (peca[1] !== "p") {
        const outras = legais(estado).filter((x) => x.para === para && x.de !== de && estado.tab[x.de] === peca);
        if (outras.length) qual = outras.some((x) => col(x.de) === col(de)) ? String(lin(de) + 1) : COLUNAS[col(de)];
      }
      san = `${letra}${qual}${m.captura ? "x" : ""}${nomeCasa(para)}${promocao ? `=${letraDe(promocao)}` : ""}`;
    }
    const s = Object.freeze({ v: 1, tab: t.tab, vez: t.vez, roque: t.roque, ep: t.ep, meio: t.meio, hist: [...estado.hist] });
    if (emXeque(s.tab, s.vez)) san += legais(s).length ? "+" : "#";
    s.hist.push(san); // hist é um array novo, só deste estado
    const lance = { de: jogada.de, para: jogada.para, san, captura: Boolean(m.captura) };
    if (promocao) lance.promocao = promocao;
    return { estado: s, lance };
  },

  resultado(estado) {
    if (!legais(estado).length) {
      return emXeque(estado.tab, estado.vez)
        ? { tipo: "xequeMate", vencedor: COR[op(estado.vez)] }
        : { tipo: "afogamento", vencedor: null };
    }
    if (estado.tab.every((p) => !p || p[1] === "k")) return { tipo: "materialInsuficiente", vencedor: null };
    if (estado.meio >= 100) return { tipo: "cinquentaLances", vencedor: null };
    return null;
  },

  serializar(estado) { return JSON.stringify(estado); },
  desserializar(texto) {
    const d = JSON.parse(texto);
    if (!Array.isArray(d.tab) || d.tab.length !== N * N) throw new Error("Estado do Gigante inválido");
    return Object.freeze(d);
  },

  pecas(estado) { return mapa(estado.tab); },
  vezDe(estado) { return COR[estado.vez]; },
  casaEmXeque(estado) {
    return emXeque(estado.tab, estado.vez) ? nomeCasa(estado.tab.indexOf(`${estado.vez}k`)) : null;
  },
  historico(estado) { return estado.hist; },

  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
  ],

  async jogadaBot(estado, nivel = "medio") {
    const lista = legais(estado);
    if (!lista.length) return null;
    const max = { facil: 1, medio: 2, dificil: 4 }[nivel] ?? 2;
    const ruido = { facil: 1.5, medio: 0.3, dificil: 0.08 }[nivel] ?? 0.3;
    // Aprofunda de 1 em 1 meio-lance; se o tempo acabar no meio, fica com a última busca completa.
    let melhor = lista[0];
    prazo = Date.now() + 900;
    try {
      for (let prof = 1; prof <= max; prof++) {
        let melhorAqui = null, nota = -Infinity;
        for (const m of [...lista].sort(ordem(estado.tab))) {
          const v = -negamax(transicao(estado, m), prof - 1, -Infinity, Infinity) + Math.random() * ruido;
          if (v > nota) { nota = v; melhorAqui = m; }
        }
        melhor = melhorAqui;
      }
    } catch (e) {
      if (!(e instanceof TempoEsgotado)) throw e;
    } finally {
      prazo = Infinity;
    }
    return { de: nomeCasa(melhor.de), para: nomeCasa(melhor.para), ...(melhor.promocao ? { promocao: "q" } : {}) };
  },

  temMaterialParaMate(estado, cor) {
    const letra = LETRA[cor];
    const meus = estado.tab.filter((p) => p && p[0] === letra && p[1] !== "k");
    if (!meus.length) return false;
    return !(meus.length === 1 && "bn".includes(meus[0][1]));
  },
};
