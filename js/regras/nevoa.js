/**
 * nevoa.js — Xadrez de Névoa: cada lado só enxerga o que as próprias peças alcançam.
 *
 * ── Regras ───────────────────────────────────────────────────────────────
 *  • Peças, roque, en passant e promoção iguais ao clássico.
 *  • Você vê: as casas das suas peças, todas as casas para onde elas podem
 *    andar ou capturar, e as casas à frente e na diagonal dos seus peões.
 *    O resto do tabuleiro fica coberto de névoa.
 *  • Não existe xeque (você não sabe o que está na névoa!): o rei pode andar
 *    para uma casa atacada, e o roque só exige o caminho livre.
 *  • Vence quem CAPTURAR o rei adversário.
 *  • Empates: só reis no tabuleiro, lado da vez sem lances, ou 50 lances
 *    de cada lado sem captura nem lance de peão.
 *
 * A visão depende só da posição das peças, então a UI calcula a névoa sozinha
 * (casasVisiveis) a partir do mesmo mapa que desenha.
 *
 * ── Estado (imutável, vai inteiro pela rede) ─────────────────────────────
 *   tab   64 casas (a1=0 … h8=63): null ou "wp", "bk"…
 *   vez   "w" | "b"     roque "KQkq" (o que ainda vale)     ep casa | null
 *   meio  meio-lances desde a última captura ou lance de peão
 *   hist  notação       fim  null | { tipo, vencedor }
 */

const COLUNAS = "abcdefgh";
const COR = { w: "brancas", b: "pretas" };
const LETRA = { brancas: "w", pretas: "b" };
const op = (c) => (c === "w" ? "b" : "w");
const col = (i) => i & 7;
const lin = (i) => i >> 3;
const nomeCasa = (i) => `${COLUNAS[col(i)]}${lin(i) + 1}`;
const indice = (casa) => (typeof casa === "string" && casa.length === 2 ? COLUNAS.indexOf(casa[0]) + (Number(casa[1]) - 1) * 8 : -1);

const CAVALO = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const ORTO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const TODAS = [...ORTO, ...DIAG];
const INICIAL = "rnbqkbnrpppppppp" + "-".repeat(32) + "pppppppprnbqkbnr";
const VALOR = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };

function passo(i, df, dr) {
  const c = col(i) + df, l = lin(i) + dr;
  return c < 0 || c > 7 || l < 0 || l > 7 ? -1 : l * 8 + c;
}

/* ---------------------------------------------------------- gerador de lances */

/**
 * Lances de `cor` (não existe xeque, então todo lance "possível" é legal).
 * Com `visao`, também devolve as casas que as peças enxergam.
 */
function gerar(est, cor, visao = null) {
  const { tab } = est;
  const lista = [];
  const ver = (j) => { if (visao && j >= 0) visao.add(j); };
  for (let i = 0; i < 64; i++) {
    const p = tab[i];
    if (!p || p[0] !== cor) continue;
    ver(i);
    const t = p[1];
    const ir = (j) => {
      if (j < 0) return false;
      ver(j);
      if (!tab[j]) { lista.push({ de: i, para: j }); return true; }
      if (tab[j][0] !== cor) lista.push({ de: i, para: j, captura: true });
      return false;
    };

    if (t === "p") {
      const dir = cor === "w" ? 1 : -1;
      const promo = lin(i) + dir === (cor === "w" ? 7 : 0) ? { promocao: true } : null;
      const f1 = passo(i, 0, dir);
      ver(f1); // o peão sempre vê a casa da frente (e quem está bloqueando)
      if (f1 >= 0 && !tab[f1]) {
        lista.push({ de: i, para: f1, ...promo });
        if (lin(i) === (cor === "w" ? 1 : 6)) {
          const f2 = passo(f1, 0, dir);
          ver(f2);
          if (!tab[f2]) lista.push({ de: i, para: f2, duplo: true });
        }
      }
      for (const df of [-1, 1]) {
        const j = passo(i, df, dir);
        if (j < 0) continue;
        ver(j);
        if (tab[j] && tab[j][0] !== cor) lista.push({ de: i, para: j, captura: true, ...promo });
        else if (!tab[j] && j === est.ep && tab[lin(i) * 8 + col(j)] === `${op(cor)}p`) {
          lista.push({ de: i, para: j, captura: true, ep: true });
        }
      }
      continue;
    }
    if (t === "n") { for (const [df, dr] of CAVALO) ir(passo(i, df, dr)); continue; }
    const dirs = t === "r" ? ORTO : t === "b" ? DIAG : TODAS;
    const max = t === "k" ? 1 : 7;
    for (const [df, dr] of dirs) {
      let j = i;
      for (let s = 0; s < max; s++) {
        j = passo(j, df, dr);
        if (!ir(j)) break;
      }
    }
    if (t === "k" && est.roque) {
      const base = cor === "w" ? 0 : 56;
      if (i === base + 4) {
        const livres = (ks) => ks.every((k) => !tab[base + k]);
        if (est.roque.includes(cor === "w" ? "K" : "k") && tab[base + 7] === `${cor}r` && livres([5, 6])) lista.push({ de: i, para: base + 6, roque: "K" });
        if (est.roque.includes(cor === "w" ? "Q" : "q") && tab[base] === `${cor}r` && livres([1, 2, 3])) lista.push({ de: i, para: base + 2, roque: "Q" });
      }
    }
  }
  return lista;
}

const cache = new WeakMap();
function legais(est) {
  if (!cache.has(est)) cache.set(est, est.fim ? [] : gerar(est, est.vez));
  return cache.get(est);
}

/** Aplica o lance m (já gerado). Devolve campos novos do estado. */
function transicao(est, m, promocao) {
  const tab = est.tab.slice();
  const p = tab[m.de];
  const cor = p[0];
  const capturada = m.ep ? tab[lin(m.de) * 8 + col(m.para)] : tab[m.para];
  if (m.ep) tab[lin(m.de) * 8 + col(m.para)] = null;
  tab[m.para] = m.promocao ? `${cor}${["q", "r", "b", "n"].includes(promocao) ? promocao : "q"}` : p;
  tab[m.de] = null;
  if (m.roque) {
    const base = cor === "w" ? 0 : 56;
    const [de, para] = m.roque === "K" ? [base + 7, base + 5] : [base, base + 3];
    tab[para] = tab[de];
    tab[de] = null;
  }
  let roque = est.roque;
  const tira = (casa, letra) => { if (m.de === casa || m.para === casa) roque = roque.replace(letra, ""); };
  tira(4, "K"); tira(4, "Q"); tira(7, "K"); tira(0, "Q");
  tira(60, "k"); tira(60, "q"); tira(63, "k"); tira(56, "q");
  return {
    tab, roque,
    ep: m.duplo ? (m.de + m.para) / 2 : null,
    vez: op(est.vez),
    meio: p[1] === "p" || capturada ? 0 : (est.meio || 0) + 1,
    capturada,
  };
}

/* ---------------------------------------------------------- visão */

/** Casas que `cor` ("w"|"b") enxerga num tabuleiro de 64 casas. */
function visaoTab(tab, cor) {
  const v = new Set();
  gerar({ tab, ep: null, roque: "" }, cor, v);
  return v;
}

/**
 * Casas visíveis para `cor` ("brancas"|"pretas") num mapa { casa: {cor, tipo} }.
 * A UI usa isto para cobrir o resto do tabuleiro de névoa.
 */
export function casasVisiveis(mapa, cor) {
  const tab = Array(64).fill(null);
  for (const [casa, p] of Object.entries(mapa)) {
    const i = indice(casa);
    if (i >= 0 && LETRA[p.cor]) tab[i] = `${LETRA[p.cor]}${p.tipo}`;
  }
  return new Set([...visaoTab(tab, LETRA[cor])].map(nomeCasa));
}

/* ---------------------------------------------------------- bot */

function avaliar(tab, cor) {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = tab[i];
    if (!p) continue;
    const c = col(i), l = lin(i);
    let x = VALOR[p[1]] + (3.5 - Math.abs(3.5 - c)) * 0.04 + (3.5 - Math.abs(3.5 - l)) * 0.03;
    if (p[1] === "p") x += (p[0] === "w" ? l - 1 : 6 - l) * 0.06;
    if (p[1] === "k") x += (p[0] === "w" ? -l : l - 7) * 0.05; // rei escondido atrás
    v += p[0] === cor ? x : -x;
  }
  return v;
}

const VITORIA = 1e5;
function negamax(no, prof, alfa, beta) {
  if (!no.tab.includes(`${no.vez}k`) && no.reiVisto?.[no.vez]) return -VITORIA - prof;
  if (prof === 0) return avaliar(no.tab, no.vez);
  const lista = gerar(no, no.vez).sort((a, b) => (b.captura ? 1 : 0) - (a.captura ? 1 : 0));
  if (!lista.length) return 0;
  let melhor = -Infinity;
  for (const m of lista) {
    const v = -negamax(filho(no, m), prof - 1, -beta, -alfa);
    if (v > melhor) melhor = v;
    if (v > alfa) alfa = v;
    if (alfa >= beta) break;
  }
  return melhor;
}

function filho(no, m) {
  const t = transicao(no, m);
  return { ...t, reiVisto: no.reiVisto };
}

/* ================================================================ interface */

function mapa(tab) {
  const r = {};
  tab.forEach((p, i) => { if (p) r[nomeCasa(i)] = { cor: COR[p[0]], tipo: p[1] }; });
  return r;
}

export const Nevoa = {
  info: { id: "nevoa", nome: "Névoa", colunas: 8, linhas: 8 },
  nevoa: true, // a UI cobre de névoa o que o jogador não enxerga
  visao: casasVisiveis,

  estadoInicial() {
    const tab = Array(64).fill(null);
    for (let i = 0; i < 64; i++) {
      const t = INICIAL[i];
      if (t !== "-") tab[i] = `${i < 32 ? "w" : "b"}${t}`;
    }
    return Object.freeze({ v: 1, tab, vez: "w", roque: "KQkq", ep: null, meio: 0, hist: [], fim: null });
  },

  jogadasLegais(estado, casa) {
    const i = indice(casa);
    return legais(estado).filter((m) => m.de === i).map((m) => ({
      de: casa, para: nomeCasa(m.para), captura: Boolean(m.captura), promocao: Boolean(m.promocao),
      opcoesPromocao: m.promocao ? ["q", "r", "b", "n"] : undefined,
    }));
  },

  aplicar(estado, jogada) {
    if (!jogada?.de || !jogada?.para) return { erro: "Jogada malformada" };
    if (estado.fim) return { erro: "A partida já terminou" };
    const de = indice(jogada.de), para = indice(jogada.para);
    const m = legais(estado).find((x) => x.de === de && x.para === para);
    if (!m) return { erro: "Jogada ilegal" };
    const quem = estado.vez;
    const peca = estado.tab[de];
    const promocao = m.promocao ? (["q", "r", "b", "n"].includes(jogada.promocao) ? jogada.promocao : "q") : undefined;
    const t = transicao(estado, m, promocao);

    let san;
    if (m.roque) san = m.roque === "K" ? "O-O" : "O-O-O";
    else {
      const letra = peca[1] === "p" ? (m.captura ? COLUNAS[col(de)] : "") : peca[1].toUpperCase();
      san = `${letra}${m.captura ? "x" : ""}${nomeCasa(para)}${promocao ? `=${promocao.toUpperCase()}` : ""}`;
    }
    let fim = null;
    if (t.capturada?.[1] === "k") { fim = { tipo: "reiCapturado", vencedor: COR[quem] }; san += "#"; }
    const s = Object.freeze({
      v: 1, tab: t.tab, vez: t.vez, roque: t.roque, ep: t.ep, meio: t.meio, hist: [...estado.hist, san], fim,
    });
    const lance = { de: jogada.de, para: jogada.para, san, captura: Boolean(m.captura) };
    if (promocao) lance.promocao = promocao;
    return { estado: s, lance };
  },

  resultado(estado) {
    if (estado.fim) return estado.fim;
    if (estado.tab.every((p) => !p || p[1] === "k")) return { tipo: "materialInsuficiente", vencedor: null };
    if (!legais(estado).length) return { tipo: "afogamento", vencedor: null };
    if (estado.meio >= 100) return { tipo: "cinquentaLances", vencedor: null };
    return null;
  },

  serializar(estado) { return JSON.stringify(estado); },
  desserializar(texto) {
    const d = JSON.parse(texto);
    if (!Array.isArray(d.tab) || d.tab.length !== 64) throw new Error("Estado da Névoa inválido");
    return Object.freeze(d);
  },

  pecas(estado) { return mapa(estado.tab); },
  vezDe(estado) { return COR[estado.vez]; },
  casaEmXeque() { return null; }, // na névoa não existe xeque
  historico(estado) { return estado.hist; },

  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
  ],

  /**
   * Bot honesto: pensa só com o que ELE enxerga (as peças inimigas escondidas
   * são apagadas antes da busca). Os lances são os de verdade.
   */
  async jogadaBot(estado, nivel = "medio") {
    const lista = legais(estado);
    if (!lista.length) return null;
    const eu = estado.vez;
    const vistas = visaoTab(estado.tab, eu);
    const tab = estado.tab.map((p, i) => (p && p[0] !== eu && !vistas.has(i) ? null : p));
    const reiVisto = { [eu]: true, [op(eu)]: tab.includes(`${op(eu)}k`) };
    const raiz = { tab, vez: eu, roque: estado.roque, ep: estado.ep, reiVisto };
    // Capturar o rei, se ele estiver à vista, ganha na hora.
    const regicida = lista.find((m) => estado.tab[m.para] === `${op(eu)}k`);
    const prof = { facil: 1, medio: 2, dificil: 3 }[nivel] ?? 2;
    const ruido = { facil: 1.6, medio: 0.35, dificil: 0.1 }[nivel] ?? 0.35;
    let melhor = regicida, nota = -Infinity;
    if (!melhor) {
      for (const m of lista) {
        const v = -negamax(filho(raiz, m), prof - 1, -Infinity, Infinity) + Math.random() * ruido;
        if (v > nota) { nota = v; melhor = m; }
      }
    }
    return { de: nomeCasa(melhor.de), para: nomeCasa(melhor.para), ...(melhor.promocao ? { promocao: "q" } : {}) };
  },

  temMaterialParaMate(estado, cor) {
    const letra = LETRA[cor];
    return estado.tab.some((p) => p && p[0] === letra && p[1] !== "k");
  },
};
