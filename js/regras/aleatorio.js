/**
 * aleatorio.js — Super Aleatório: xadrez clássico + cartas de casualidade.
 *
 * ── Regras ───────────────────────────────────────────────────────────────
 *  • Começa como o clássico (mesmas peças, roque, en passant, promoção).
 *  • A cada 6 a 10 lances (sorteado de novo a cada carta) sai uma carta
 *    (aleatorioCartas.js). Carta de REGRA muda o jogo por alguns lances;
 *    carta INSTANTÂNEA mexe no tabuleiro na hora.
 *  • Xeque e mate valem como sempre, mas sob as regras do momento: com
 *    "Trégua" ninguém captura, então ninguém está em xeque; com "Portal" a
 *    torre ameaça pela borda, e assim por diante.
 *  • Rede de segurança: se uma regra deixar o lado da vez sem nenhum lance,
 *    ele joga como no clássico (uma carta nunca afoga ninguém sozinha). E a
 *    carta sorteada nunca deixa o rei de quem acabou de jogar capturável:
 *    se deixaria, sorteia outra.
 *  • Se um rei sumir mesmo assim, quem o capturou vence ("regicídio").
 *
 * Por que um gerador próprio em vez do chess.js: as cartas mudam o jeito de
 * andar das peças (peão para trás, borda que vira portal, peça fantasma…),
 * coisa que o chess.js não sabe fazer.
 *
 * ── Estado (imutável, vai inteiro pela rede) ─────────────────────────────
 *   tab     64 casas (a1=0 … h8=63): null ou "wp", "bk"…
 *   vez     "w" | "b"        roque  "KQkq" (o que ainda vale)    ep  casa | null
 *   n       lances feitos    prox   lance em que sai a próxima carta
 *   ativa   null | { id, lado?, tipo?, ate }   carta de regra valendo até o lance `ate`
 *   carta   null | { n, id, lado?, tipo?, lance }   a última carta que saiu (a UI mostra quando n muda)
 *   antes   tabuleiro logo antes da carta instantânea (só no lance em que ela saiu: a UI anima em dois tempos)
 *   seed    semente do sorteio: host e réplicas chegam nas MESMAS cartas
 *   recentes ids das últimas cartas (para não repetir logo)
 *   hist    notação    fim  null | { tipo, vencedor }
 */
import { CARTAS, CARTA_POR_ID, INTERVALO_CARTAS } from "./aleatorioCartas.js";

const COLUNAS = "abcdefgh";
const COR = { w: "brancas", b: "pretas" };
const op = (c) => (c === "w" ? "b" : "w");
const col = (i) => i & 7;
const lin = (i) => i >> 3;
const nomeCasa = (i) => `${COLUNAS[col(i)]}${lin(i) + 1}`;
const indice = (casa) => (typeof casa === "string" && casa.length === 2 ? COLUNAS.indexOf(casa[0]) + (Number(casa[1]) - 1) * 8 : -1);

const CAVALO = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const CAMELO = [[1, 3], [3, 1], [-1, 3], [-3, 1], [1, -3], [3, -1], [-1, -3], [-3, -1]];
const ORTO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const TODAS = [...ORTO, ...DIAG];
const INICIAL = "rnbqkbnrpppppppp" + "-".repeat(32) + "pppppppprnbqkbnr";
const VALOR = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };

/* ------------------------------------------------------------------ sorteio */

/** Gerador pseudoaleatório (mulberry32) com a semente guardada no estado. */
class Sorte {
  constructor(seed) { this.seed = seed >>> 0; }
  n() {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a, b) { return a + Math.floor(this.n() * (b - a + 1)); }
  pick(lista) { return lista[Math.floor(this.n() * lista.length)]; }
  embaralhar(lista) {
    const l = [...lista];
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(this.n() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    return l;
  }
}

/** Regra valendo agora, como bandeiras: { portal: true }, { imortal: "w" }, { gelo: "n" }… */
function regrasDe(ativa) {
  if (!ativa) return {};
  return { [ativa.id]: ativa.lado || ativa.tipo || true };
}

/* ---------------------------------------------------------- gerador de lances */

/** Uma casa adiante (df colunas, dr linhas). Com Portal, as colunas a e h se ligam. */
function passo(i, df, dr, R) {
  let c = col(i) + df;
  const l = lin(i) + dr;
  if (l < 0 || l > 7) return -1;
  if (c < 0 || c > 7) { if (!R.portal) return -1; c = (c + 8) % 8; }
  return l * 8 + c;
}

function podeCapturar(tab, de, para, R) {
  const a = tab[de], b = tab[para];
  if (!b) return false;
  if (a[0] === b[0]) return Boolean(R.canibal) && b[1] !== "k"; // Canibalismo
  if (R.paz) return false;
  if (R.imortal === b[0]) return false;
  if (R.blindados && b[1] === "p") return false;
  if (R.contra && a[1] === "k") return false; // o rei capturando morreria
  return true;
}

/** Lances "possíveis" (sem olhar se o próprio rei fica exposto). */
function pseudo(est, cor, R, comRoque = true) {
  const { tab } = est;
  const lista = [];
  for (let i = 0; i < 64; i++) {
    const p = tab[i];
    if (!p || p[0] !== cor) continue;
    const t = p[1];
    if (R.gelo === t) continue;
    if (R.revolta && t !== "p" && t !== "k") continue;
    /** Tenta ir para j. Devolve true se a casa estava vazia (o deslize continua). */
    const ir = (j, extra) => {
      if (j < 0 || j === i) return false;
      if (!tab[j]) { lista.push({ de: i, para: j, ...extra }); return true; }
      if (podeCapturar(tab, i, j, R)) lista.push({ de: i, para: j, captura: true, ...extra });
      return false;
    };

    if (t === "p") {
      const dir = (cor === "w" ? 1 : -1) * (R.inverso ? -1 : 1);
      const ultima = cor === "w" ? 7 : 0;
      const promo = (j) => (lin(j) === ultima ? { promocao: true } : null);
      const f1 = passo(i, 0, dir, R);
      if (f1 >= 0 && !tab[f1]) {
        lista.push({ de: i, para: f1, ...promo(f1) });
        const inicio = cor === "w" ? 1 : 6;
        if ((lin(i) === inicio && !R.inverso) || R.turbo) {
          const f2 = passo(f1, 0, dir, R);
          if (f2 >= 0 && !tab[f2]) lista.push({ de: i, para: f2, duplo: true, ...promo(f2) });
        }
      }
      const dirNormal = cor === "w" ? 1 : -1;
      for (const [df, dr] of R.furia ? TODAS : [[-1, dir], [1, dir]]) {
        const j = passo(i, df, dr, R);
        if (j < 0) continue;
        if (tab[j]) {
          if (podeCapturar(tab, i, j, R)) lista.push({ de: i, para: j, captura: true, ...promo(j) });
        } else if (j === est.ep && dr === dirNormal && df !== 0) {
          const vitima = lin(i) * 8 + col(j); // en passant: o peão capturado está ao lado
          if (tab[vitima] === `${op(cor)}p` && podeCapturar(tab, i, vitima, R)) lista.push({ de: i, para: j, captura: true, ep: true });
        }
      }
      if (R.lateral) for (const df of [-1, 1]) { const j = passo(i, df, 0, R); if (j >= 0 && !tab[j]) lista.push({ de: i, para: j }); }
      if (R.cavalaria) for (const [df, dr] of CAVALO) ir(passo(i, df, dr, R), promo(passo(i, df, dr, R)) || undefined);
      continue;
    }

    const tm = R.confusao ? ({ r: "b", b: "r" }[t] || t) : t; // Confusão: torre ↔ bispo
    if (tm === "n") for (const [df, dr] of R.camelo ? CAMELO : CAVALO) ir(passo(i, df, dr, R));
    const dirs = tm === "r" ? ORTO : tm === "b" ? DIAG : tm === "q" || tm === "k" ? TODAS : [];
    const max = tm === "k" ? (R.reiguerreiro ? 7 : 1) : R.lentidao ? 2 : 7;
    for (const [df, dr] of dirs) {
      let j = i;
      for (let s = 0; s < max; s++) {
        j = passo(j, df, dr, R);
        if (j < 0 || j === i) break;
        if (!ir(j) && !(R.fantasma && tm !== "k")) break;
      }
    }
    if (R.cavalaria && t !== "k" && tm !== "n") for (const [df, dr] of CAVALO) ir(passo(i, df, dr, R));

    if (t === "k" && comRoque) roques(est, i, cor, R, lista);
  }
  if (R.semrecuo) return lista.filter((m) => (cor === "w" ? lin(m.para) >= lin(m.de) : lin(m.para) <= lin(m.de)));
  return lista;
}

function roques(est, i, cor, R, lista) {
  const { tab, roque } = est;
  const base = cor === "w" ? 0 : 56;
  if (i !== base + 4 || ameacado(tab, cor, R)) return;
  const livreESeguro = (vazias, seguras) =>
    vazias.every((k) => !tab[base + k]) &&
    seguras.every((k) => { const t = tab.slice(); t[base + k] = t[i]; t[i] = null; return !ameacado(t, cor, R); });
  if (roque.includes(cor === "w" ? "K" : "k") && tab[base + 7] === `${cor}r` && livreESeguro([5, 6], [5, 6])) {
    lista.push({ de: i, para: base + 6, roque: "K" });
  }
  if (roque.includes(cor === "w" ? "Q" : "q") && tab[base] === `${cor}r` && livreESeguro([1, 2, 3], [3, 2])) {
    lista.push({ de: i, para: base + 2, roque: "Q" });
  }
}

/** O rei de `cor` pode ser capturado agora (sob as regras R)? */
function ameacado(tab, cor, R) {
  if (R.contra) return false; // com Contra-Captura, quem captura o rei morre: não há ameaça
  const rei = tab.indexOf(`${cor}k`);
  if (rei < 0) return false;
  return pseudo({ tab, ep: null, roque: "" }, op(cor), R, false).some((m) => m.para === rei && m.captura);
}

/* ---------------------------------------------------------- aplicar um lance */

function promoverPeao(p, i) {
  return p[1] === "p" && lin(i) === (p[0] === "w" ? 7 : 0) ? `${p[0]}q` : p;
}

/** Faz o lance m sob as regras R. Devolve o tabuleiro novo e o que aconteceu. */
function mover(est, m, R, promocao) {
  const tab = est.tab.slice();
  const p = tab[m.de], alvo = tab[m.para];
  let semDeslize = false;
  const inimigo = m.captura && alvo && alvo[0] !== p[0];
  if (m.roque) {
    const base = m.de - 4;
    tab[m.para] = p; tab[m.de] = null;
    if (m.roque === "K") { tab[base + 5] = tab[base + 7]; tab[base + 7] = null; }
    else { tab[base + 3] = tab[base]; tab[base] = null; }
  } else if (inimigo && R.contra) {
    tab[m.de] = null; // Contra-Captura: o atacante morre, o alvo fica
    semDeslize = true;
  } else if (inimigo && R.conversao && alvo[1] !== "k") {
    tab[m.para] = promoverPeao(`${p[0]}${alvo[1]}`, m.para); // vira do meu time; minha peça fica onde estava
    semDeslize = true;
  } else {
    if (m.ep) tab[lin(m.de) * 8 + col(m.para)] = null;
    tab[m.para] = m.promocao ? `${p[0]}${["q", "r", "b", "n"].includes(promocao) ? promocao : "q"}` : p;
    tab[m.de] = null;
    if (R.explosivo && m.captura) {
      for (const [df, dr] of TODAS) {
        const j = passo(m.para, df, dr, {});
        if (j >= 0 && tab[j] && !"kp".includes(tab[j][1])) tab[j] = null;
      }
    }
  }
  let roque = est.roque;
  for (const [casa, letras] of [[0, "Q"], [7, "K"], [4, "KQ"], [56, "q"], [63, "k"], [60, "kq"]]) {
    if (m.de === casa || m.para === casa) for (const l of letras) roque = roque.replace(l, "");
  }
  const ep = m.duplo && col(m.de) === col(m.para) && !R.inverso ? (m.de + m.para) / 2 : null;
  return { tab, roque, ep, semDeslize };
}

/** Lance + o tempo passando (a carta de regra vence). Não sorteia carta. */
function transicao(est, m, promocao) {
  const R = regrasDe(est.ativa);
  const r = mover(est, m, R, promocao);
  const n = est.n + 1;
  const ativa = est.ativa && n < est.ativa.ate ? est.ativa : null;
  return { tab: r.tab, roque: r.roque, ep: r.ep, vez: op(est.vez), n, ativa, semDeslize: r.semDeslize };
}

/* ---------------------------------------------------------- lances legais */

function filtrarSeguros(est, lista) {
  return lista.filter((m) => {
    const t = transicao(est, m);
    // o próprio rei tem de continuar vivo (ex.: rei "capturando" com Contra-Captura morreria) e a salvo
    return t.tab.includes(`${est.vez}k`) && !ameacado(t.tab, est.vez, regrasDe(t.ativa));
  });
}

function calcularLegais(est) {
  const R = regrasDe(est.ativa);
  let lista = filtrarSeguros(est, pseudo(est, est.vez, R));
  if (R.sede) { const c = lista.filter((m) => m.captura); if (c.length) lista = c; }
  // Rede de segurança: a carta não pode deixar ninguém sem lance. As peças voltam a andar
  // como no clássico, mas o que a carta diz sobre CAPTURA continua valendo, e o rei nunca é
  // capturado por esse caminho.
  if (!lista.length && est.ativa) {
    const soCaptura = {};
    for (const k of ["paz", "imortal", "blindados", "contra"]) if (R[k]) soCaptura[k] = R[k];
    lista = filtrarSeguros(est, pseudo(est, est.vez, soCaptura).filter((m) => est.tab[m.para]?.[1] !== "k"));
  }
  return lista;
}

const cacheLegais = new WeakMap();
function legais(est) {
  let l = cacheLegais.get(est);
  if (!l) { l = calcularLegais(est); cacheLegais.set(est, l); }
  return l;
}

/* ---------------------------------------------------------- cartas instantâneas */

const peaoPode = (i) => lin(i) !== 0 && lin(i) !== 7; // peão nunca fica na primeira/última fileira
const casasDe = (tab, filtro) => tab.map((p, i) => (p && filtro(p, i) ? i : -1)).filter((i) => i >= 0);
const vizinhas = (i) => TODAS.map(([df, dr]) => passo(i, df, dr, {})).filter((j) => j >= 0);

/** Cada função mexe em t.tab (e t.roque) e devolve true se a carta "pegou". */
const INSTANTANEAS = {
  terremoto(t, s) {
    let mexeu = 0;
    for (const i of s.embaralhar(casasDe(t.tab, (p) => p[1] !== "k"))) {
      if (s.n() > 0.4) continue;
      const p = t.tab[i];
      const livres = vizinhas(i).filter((j) => !t.tab[j] && (p[1] !== "p" || peaoPode(j)));
      if (!livres.length) continue;
      t.tab[s.pick(livres)] = p; t.tab[i] = null; mexeu++;
    }
    return mexeu >= 2;
  },
  bagunca(t, s) {
    let mudou = false;
    for (const cor of ["w", "b"]) {
      const casas = casasDe(t.tab, (p) => p[0] === cor && !"kp".includes(p[1]));
      const pecas = s.embaralhar(casas.map((i) => t.tab[i]));
      casas.forEach((i, k) => { if (t.tab[i] !== pecas[k]) mudou = true; t.tab[i] = pecas[k]; });
    }
    return mudou;
  },
  metamorfose(t, s) {
    for (const cor of ["w", "b"]) {
      const casas = casasDe(t.tab, (p) => p[0] === cor && p[1] !== "k");
      if (!casas.length) return false;
      const i = s.pick(casas);
      const tipos = ["n", "b", "r", "q", ...(peaoPode(i) ? ["p"] : [])].filter((x) => x !== t.tab[i][1]);
      t.tab[i] = cor + s.pick(tipos);
    }
    return true;
  },
  promocao(t) {
    let algum = false;
    for (const cor of ["w", "b"]) {
      const peoes = casasDe(t.tab, (p) => p === `${cor}p`);
      if (!peoes.length) continue;
      const i = peoes.reduce((a, b) => (cor === "w" ? (lin(b) > lin(a) ? b : a) : (lin(b) < lin(a) ? b : a)));
      t.tab[i] = `${cor}q`; algum = true;
    }
    return algum;
  },
  rebaixamento(t) {
    const damas = casasDe(t.tab, (p) => p[1] === "q");
    for (const i of damas) t.tab[i] = t.tab[i][0] + (peaoPode(i) ? "p" : "n");
    return damas.length > 0;
  },
  meteoro(t, s) {
    let algum = false;
    for (const cor of ["w", "b"]) {
      const casas = casasDe(t.tab, (p) => p[0] === cor && p[1] !== "k");
      if (casas.length) { t.tab[s.pick(casas)] = null; algum = true; }
    }
    return algum;
  },
  reforcos(t, s) {
    let n = 0;
    for (const cor of ["w", "b"]) {
      const linhas = cor === "w" ? [1, 2] : [6, 5];
      const livres = s.embaralhar(casasDe(Array(64).fill(1), (_p, i) => linhas.includes(lin(i)) && !t.tab[i]));
      for (const i of livres.slice(0, 2)) { t.tab[i] = `${cor}p`; n++; }
    }
    return n > 0;
  },
  espelho(t) {
    const velho = t.tab.slice();
    for (let i = 0; i < 64; i++) t.tab[i] = velho[lin(i) * 8 + 7 - col(i)];
    t.roque = "";
    return true;
  },
  ressurreicao(t, s) {
    let algum = false;
    for (const cor of ["w", "b"]) {
      const conta = (tipo) => t.tab.filter((p) => p === cor + tipo).length;
      const falta = ["q", "r", "b", "n", "p"].find((tipo) => conta(tipo) < [...INICIAL].filter((x) => x === tipo).length / 2);
      if (!falta) continue;
      const linha = falta === "p" ? (cor === "w" ? 1 : 6) : cor === "w" ? 0 : 7;
      const livres = casasDe(Array(64).fill(1), (_p, i) => lin(i) === linha && !t.tab[i]);
      if (!livres.length) continue;
      t.tab[s.pick(livres)] = cor + falta; algum = true;
    }
    return algum;
  },
  traicao(t, s) {
    for (const cor of ["w", "b"]) {
      const casas = casasDe(t.tab, (p, i) => p[0] === cor && !"kq".includes(p[1]) && (p[1] !== "p" || peaoPode(i)));
      if (!casas.length) return false;
      const i = s.pick(casas);
      t.tab[i] = op(cor) + t.tab[i][1];
    }
    return true;
  },
  teleporte(t, s) {
    for (const cor of ["w", "b"]) {
      const rei = t.tab.indexOf(`${cor}k`);
      const casas = casasDe(t.tab, (p) => p[0] === cor && p[1] !== "k" && (p[1] !== "p" || peaoPode(rei)));
      if (rei < 0 || !casas.length) return false;
      const i = s.pick(casas);
      [t.tab[rei], t.tab[i]] = [t.tab[i], t.tab[rei]];
      t.roque = t.roque.replace(cor === "w" ? /[KQ]/g : /[kq]/g, "");
    }
    return true;
  },
};

/**
 * Sorteia a carta do lance (mexe em s). Tenta de novo se a carta não serve:
 * não pega no tabuleiro, deixa o rei de quem acabou de jogar capturável ou
 * deixa o lado da vez sem nenhum lance.
 */
function sortearCarta(s, quemJogou) {
  const sorte = new Sorte(s.seed);
  for (let tentativa = 0; tentativa < 40; tentativa++) {
    const def = sorte.pick(CARTAS.filter((c) => !s.recentes.includes(c.id)));
    const t = { tab: s.tab.slice(), roque: s.roque, ep: s.ep, ativa: s.ativa, vez: s.vez, n: s.n };
    const carta = { id: def.id };
    if (def.tipo === "regra") {
      if (def.id === "imortal") carta.lado = sorte.pick(["w", "b"]);
      if (def.id === "gelo") {
        const tipos = ["n", "b", "r", "q"].filter((x) => t.tab.some((p) => p?.[1] === x));
        if (!tipos.length) continue;
        carta.tipo = sorte.pick(tipos);
      }
      t.ativa = { ...carta, ate: s.n + def.dur };
    } else {
      if (!INSTANTANEAS[def.id](t, sorte)) continue;
      t.ep = null;
    }
    if (!t.tab.includes("wk") || !t.tab.includes("bk")) continue;
    if (ameacado(t.tab, quemJogou, regrasDe(t.ativa))) continue;
    if (!calcularLegais(t).length) continue;
    if (def.tipo === "instantanea") s.antes = s.tab;
    s.tab = t.tab; s.roque = t.roque; s.ep = t.ep; s.ativa = t.ativa;
    s.ncartas++;
    s.carta = { n: s.ncartas, ...carta, lance: s.n };
    s.recentes = [...s.recentes, def.id].slice(-8);
    break;
  }
  s.prox = s.n + sorte.int(INTERVALO_CARTAS.min, INTERVALO_CARTAS.max);
  s.seed = sorte.seed;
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
    v += p[0] === cor ? x : -x;
  }
  return v;
}

const MATE = 1e5;
function negamax(no, prof, alfa, beta) {
  if (!no.tab.includes(`${no.vez}k`)) return -MATE - prof;
  if (prof === 0) return avaliar(no.tab, no.vez);
  const lista = pseudo(no, no.vez, regrasDe(no.ativa), false).sort((a, b) => (b.captura ? 1 : 0) - (a.captura ? 1 : 0));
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

export const Aleatorio = {
  info: { id: "aleatorio", nome: "Super Aleatório", colunas: 8, linhas: 8 },
  cartas: true, // a UI mostra as cartas e o botão de regras

  estadoInicial() {
    const tab = Array(64).fill(null);
    for (let i = 0; i < 64; i++) {
      const t = INICIAL[i];
      if (t !== "-") tab[i] = `${i < 32 ? "w" : "b"}${t}`;
    }
    const sorte = new Sorte((Math.random() * 2 ** 32) >>> 0);
    const prox = sorte.int(INTERVALO_CARTAS.min, INTERVALO_CARTAS.max);
    return Object.freeze({
      v: 1, tab, vez: "w", roque: "KQkq", ep: null, n: 0, prox, ativa: null, carta: null, antes: null,
      ncartas: 0, recentes: [], seed: sorte.seed, hist: [], fim: null,
    });
  },

  jogadasLegais(estado, casa) {
    if (estado.fim) return [];
    const i = indice(casa);
    const porDestino = new Map();
    for (const m of legais(estado)) {
      if (m.de !== i || porDestino.has(m.para)) continue;
      porDestino.set(m.para, {
        de: casa, para: nomeCasa(m.para), captura: Boolean(m.captura), promocao: Boolean(m.promocao),
        opcoesPromocao: m.promocao ? ["q", "r", "b", "n"] : undefined,
      });
    }
    return [...porDestino.values()];
  },

  aplicar(estado, jogada) {
    if (!jogada?.de || !jogada?.para) return { erro: "Jogada malformada" };
    if (estado.fim) return { erro: "A partida já terminou" };
    const de = indice(jogada.de), para = indice(jogada.para);
    const m = legais(estado).find((x) => x.de === de && x.para === para);
    if (!m) return { erro: "Jogada ilegal" };
    const quem = estado.vez;
    const peca = estado.tab[de];
    const t = transicao(estado, m, jogada.promocao);
    const s = {
      ...estado, tab: t.tab, roque: t.roque, ep: t.ep, vez: t.vez, n: t.n, ativa: t.ativa,
      antes: null, recentes: [...estado.recentes], hist: [...estado.hist], fim: null,
    };
    if (!s.tab.includes(`${op(quem)}k`)) s.fim = { tipo: "regicidio", vencedor: COR[quem] };
    const cartasAntes = s.ncartas;
    if (!s.fim && s.n >= s.prox) sortearCarta(s, quem);
    const saiuCarta = s.ncartas !== cartasAntes;

    let san;
    if (m.roque) san = m.roque === "K" ? "O-O" : "O-O-O";
    else {
      const letra = peca[1] === "p" ? (m.captura ? COLUNAS[col(de)] : "") : peca[1].toUpperCase();
      const promo = m.promocao ? `=${(["q", "r", "b", "n"].includes(jogada.promocao) ? jogada.promocao : "q").toUpperCase()}` : "";
      san = `${letra}${m.captura ? "x" : ""}${nomeCasa(para)}${promo}`;
    }
    const congelado = Object.freeze(s);
    if (!s.fim && ameacado(s.tab, s.vez, regrasDe(s.ativa))) san += legais(congelado).length ? "+" : "#";
    if (saiuCarta) san += ` ${CARTA_POR_ID[s.carta.id].icone}`;
    s.hist.push(san);

    const lance = { de: jogada.de, para: jogada.para, san, captura: Boolean(m.captura) };
    if (m.promocao) lance.promocao = jogada.promocao || "q";
    if (t.semDeslize) lance.semDeslize = true;
    if (saiuCarta) lance.carta = s.carta.n;
    return { estado: congelado, lance };
  },

  resultado(estado) {
    if (estado.fim) return estado.fim;
    if (!legais(estado).length) {
      return ameacado(estado.tab, estado.vez, regrasDe(estado.ativa))
        ? { tipo: "xequeMate", vencedor: COR[op(estado.vez)] }
        : { tipo: "afogamento", vencedor: null };
    }
    if (estado.tab.every((p) => !p || p[1] === "k")) return { tipo: "materialInsuficiente", vencedor: null };
    return null;
  },

  serializar(estado) { return JSON.stringify(estado); },
  desserializar(texto) {
    const d = JSON.parse(texto);
    if (!Array.isArray(d.tab) || d.tab.length !== 64) throw new Error("Estado do Super Aleatório inválido");
    return Object.freeze(d);
  },

  pecas(estado) { return mapa(estado.tab); },
  vezDe(estado) { return COR[estado.vez]; },
  casaEmXeque(estado) {
    if (!ameacado(estado.tab, estado.vez, regrasDe(estado.ativa))) return null;
    return nomeCasa(estado.tab.indexOf(`${estado.vez}k`));
  },
  historico(estado) { return estado.hist; },

  /** Para a UI: a última carta (mostra quando `carta.n` muda), a regra valendo e o tabuleiro de antes da carta. */
  extras(estado) {
    return {
      carta: estado.carta,
      ativa: estado.ativa ? { ...estado.ativa, restam: estado.ativa.ate - estado.n } : null,
      pecasAntes: estado.antes ? mapa(estado.antes) : null,
    };
  },

  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
  ],

  /** Bot: busca curta (1 a 4 meio-lances) que já entende a regra da carta valendo. */
  async jogadaBot(estado, nivel = "medio") {
    const lista = legais(estado);
    if (!lista.length) return null;
    const prof = { facil: 1, medio: 2, dificil: 4 }[nivel] ?? 2;
    const ruido = { facil: 1.6, medio: 0.35, dificil: 0.12 }[nivel] ?? 0.35;
    let melhor = null, nota = -Infinity;
    for (const m of lista) {
      const v = -negamax(transicao(estado, m), prof - 1, -Infinity, Infinity) + Math.random() * ruido;
      if (v > nota) { nota = v; melhor = m; }
    }
    return { de: nomeCasa(melhor.de), para: nomeCasa(melhor.para), ...(melhor.promocao ? { promocao: "q" } : {}) };
  },

  temMaterialParaMate(estado, cor) {
    const letra = cor === "brancas" ? "w" : "b";
    const meus = estado.tab.filter((p) => p && p[0] === letra && p[1] !== "k");
    if (!meus.length) return false;
    return !(meus.length === 1 && "bn".includes(meus[0][1]));
  },
};
