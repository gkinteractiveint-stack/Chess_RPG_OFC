/**
 * rpg.js — Xadrez RPG: o xadrez de sempre + peças com ficha de RPG e confrontos
 * em batalha por turnos. Implementa a MESMA interface das outras variantes
 * (ver interface.js) e mais três métodos opcionais: pendencia(), responder()
 * e respostaBot().
 *
 * ── Regras ───────────────────────────────────────────────────────────────
 *  • Cada peça tem vida, ataque, velocidade e um poder (rpgDados.js).
 *  • Contra-ataques: cada lado começa com 1. A cada 3 investidas (capturas
 *    tentadas) o lado ganha mais 1.
 *  • Quando uma peça investe sobre outra, o dono da peça atacada pode gastar
 *    1 contra-ataque e ENTRAR EM CONFRONTO em vez de aceitar a captura.
 *  • Confronto: cada líder (o atacante e o atacado) leva até 2 aliados que
 *    estejam encostados nele (as 8 casas em volta) — de 1×1 até 3×3.
 *    Por padrão o rei não entra como ajudante (se ele morre, o lado perde).
 *  • Batalha por turnos: a cada rodada as peças agem da mais rápida para a
 *    mais lenta. Ações: Atacar, Poder (1× por batalha) e Defender.
 *  • Quem perde a vida morre e sai do tabuleiro. Os sobreviventes CONTINUAM
 *    com a vida que sobrou no próximo confronto.
 *  • Se o líder atacante vence e sobrevive, ele ocupa a casa (a captura vale).
 *    Se o lado defensor vence, o atacante morre e o defensor fica onde está.
 *    De qualquer jeito, a vez passa para o adversário.
 *  • Se um rei morrer (numa batalha, ou capturado porque ficou exposto depois
 *    de uma batalha), o dono dele perde a partida ("regicídio").
 *
 * ── Estado (imutável, vai inteiro pela rede) ─────────────────────────────
 *   fen     posição atual (chess.js cuida de movimentos, xeque e mate)
 *   uni     { casa: { id, hp } }      vida de cada peça
 *   contra  { brancas, pretas }       contra-ataques disponíveis
 *   inv     { brancas, pretas }       investidas feitas (a cada 3, +1 contra)
 *   seed    semente do sorteio: todo mundo (host e réplicas) chega no MESMO
 *           dano, porque a sorte faz parte do estado
 *   hist    notação dos lances
 *   pend    null | { tipo:"confronto", ... } | { tipo:"batalha", cor, b }
 *   ultima  a última batalha que terminou (a tela usa para mostrar o final)
 *   fim     null | { tipo:"regicidio", vencedor }
 *
 * Como a posição muda por fora das regras do xadrez (peças morrem em
 * batalha), não dá para reconstruir a partida a partir dos lances: por isso
 * guardamos a posição atual em vez da lista de lances. A consequência é que
 * a repetição tripla não é verificada neste modo.
 */
import { Chess } from "../../vendor/chess.js";
import { FICHAS, PODERES, REGRAS_RPG as RG } from "./rpgDados.js";

const COR = { w: "brancas", b: "pretas" };
const LETRA = { brancas: "w", pretas: "b" };
const oposta = (c) => (c === "brancas" ? "pretas" : "brancas");
const COLUNAS = "abcdefgh";

/* ------------------------------------------------------------------ util */

/** Gerador pseudoaleatório (mulberry32): devolve [valor 0..1, nova semente]. */
function sortear(seed) {
  const s = (seed + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

/** Congela o estado (raso) para ninguém mexer sem querer. */
function congelar(s) { return Object.freeze(s); }
/** Cópia de trabalho profunda (o estado é pequeno: copiar é barato e seguro). */
const copiar = (s) => JSON.parse(JSON.stringify(s));

const cacheChess = new WeakMap();
/** Instância Chess posicionada no estado (sem validar: um rei pode ter morrido). */
function novoChess(fen) {
  const c = new Chess();
  c.load(fen, { skipValidation: true });
  return c;
}
function chessDe(estado) {
  let c = cacheChess.get(estado);
  if (!c) { c = novoChess(estado.fen); cacheChess.set(estado, c); }
  return c;
}

function vizinhas(casa) {
  const col = COLUNAS.indexOf(casa[0]), lin = +casa[1];
  const r = [];
  for (let dc = -1; dc <= 1; dc++) for (let dl = -1; dl <= 1; dl++) {
    if (!dc && !dl) continue;
    const c = col + dc, l = lin + dl;
    if (c >= 0 && c < 8 && l >= 1 && l <= 8) r.push(`${COLUNAS[c]}${l}`);
  }
  return r;
}

const forca = (tipo, hp) => hp * FICHAS[tipo].atk;

/** Move as fichas de vida junto com as peças depois de um lance normal do chess.js. */
function moverUnidades(uni, m) {
  const u = uni[m.from];
  delete uni[m.from];
  if (m.flags.includes("e")) delete uni[`${m.to[0]}${m.from[1]}`]; // en passant
  delete uni[m.to];
  if (m.promotion) u.hp = FICHAS[m.promotion].hp; // promovido: ficha nova, vida cheia
  uni[m.to] = u;
  const lin = m.color === "w" ? 1 : 8;
  if (m.flags.includes("k")) { uni[`f${lin}`] = uni[`h${lin}`]; delete uni[`h${lin}`]; }
  if (m.flags.includes("q")) { uni[`d${lin}`] = uni[`a${lin}`]; delete uni[`a${lin}`]; }
}

/** Acha a jogada legal (Move verbose do chess.js) correspondente. */
function acharJogada(c, jogada) {
  return c.moves({ square: jogada.de, verbose: true }).find((m) =>
    m.to === jogada.para && (!m.promotion || m.promotion === (jogada.promocao || "q"))) || null;
}

/** Casa da peça atacada (no en passant ela não está no destino). */
const casaAtacada = (m) => (m.flags.includes("e") ? `${m.to[0]}${m.from[1]}` : m.to);

/* ------------------------------------------------------------- equipes */

/** Até 2 aliados encostados no líder, os mais fortes primeiro (sem o rei, por padrão). */
function ajudantes(c, uni, centro, cor) {
  const lista = [];
  for (const casa of vizinhas(centro)) {
    const p = c.get(casa);
    if (!p || COR[p.color] !== cor) continue;
    if (p.type === "k" && !RG.REI_AJUDA) continue;
    lista.push({ casa, tipo: p.type, cor, hp: uni[casa].hp });
  }
  return lista.sort((a, b) => forca(b.tipo, b.hp) - forca(a.tipo, a.hp)).slice(0, RG.MAX_AJUDANTES);
}

function montarEquipes(c, uni, m) {
  const cor = COR[m.color], alvo = casaAtacada(m);
  const lider = (casa, corL) => {
    const p = c.get(casa);
    return { casa, tipo: p.type, cor: corL, hp: uni[casa].hp, lider: true };
  };
  return {
    atacantes: [lider(m.from, cor), ...ajudantes(c, uni, m.from, cor)],
    defensores: [lider(alvo, oposta(cor)), ...ajudantes(c, uni, alvo, oposta(cor))],
  };
}

/* ------------------------------------------------------------- batalha */

function criarBatalha(s, p) {
  const u = [];
  for (const e of [...p.equipes.atacantes, ...p.equipes.defensores]) {
    const f = FICHAS[e.tipo];
    u.push({ uid: u.length, cor: e.cor, tipo: e.tipo, casa: e.casa, hp: e.hp, hpMax: f.hp,
      atk: f.atk, vel: f.vel, poder: false, def: false, buff: 1, lider: Boolean(e.lider) });
  }
  const b = {
    id: ++s.nb, de: p.de, para: p.para, alvo: p.alvo, promocao: p.promocao, san: p.san,
    atacante: p.atacante, rei: u.some((x) => x.tipo === "k"),
    u, ordem: [], i: 0, rodada: 0, log: [], fim: null,
  };
  novaRodada(b);
  return b;
}

function novaRodada(b) {
  b.rodada++;
  b.ordem = b.u.filter((x) => x.hp > 0)
    // mais rápido primeiro; empate de velocidade: o lado atacante (tem a iniciativa)
    .sort((x, y) => (y.vel - x.vel) || ((x.cor === b.atacante ? 0 : 1) - (y.cor === b.atacante ? 0 : 1)) || (x.uid - y.uid))
    .map((x) => x.uid);
  b.i = 0;
}

const vivos = (b, cor) => b.u.filter((x) => x.hp > 0 && x.cor === cor);
const daVez = (b) => b.u[b.ordem[b.i]];

/** Sorteio dentro de uma ação: lê e avança a semente do estado. */
function rand(s) {
  const [v, nova] = sortear(s.seed);
  s.seed = nova;
  return v;
}

function golpear(s, ator, alvo, mult) {
  const variacao = 1 - RG.VARIACAO + rand(s) * RG.VARIACAO * 2;
  const critico = rand(s) < RG.CRITICO_CHANCE;
  let dano = ator.atk * ator.buff * mult * variacao * (critico ? RG.CRITICO_MULT : 1);
  if (alvo.def) dano *= RG.DEFESA_MULT;
  dano = Math.max(1, Math.round(dano));
  alvo.hp = Math.max(0, alvo.hp - dano);
  return { uid: alvo.uid, dano, critico, defendeu: alvo.def, morreu: alvo.hp === 0, hp: alvo.hp };
}

function curar(alvo, qtd) {
  const antes = alvo.hp;
  alvo.hp = Math.min(alvo.hpMax, alvo.hp + Math.round(qtd));
  return { uid: alvo.uid, cura: alvo.hp - antes, hp: alvo.hp };
}

/** Escolhe o alvo pedido (se válido) ou o inimigo vivo mais fraco. */
function alvoValido(b, ator, uid) {
  const inimigos = vivos(b, oposta(ator.cor));
  return inimigos.find((x) => x.uid === uid) || inimigos.sort((x, y) => x.hp - y.hp)[0];
}

/** Executa a ação da peça da vez. Devolve o evento ou { erro }. */
function agir(s, b, acao) {
  const ator = daVez(b);
  ator.def = false; // a defesa dura até o próximo turno da própria peça
  const tipo = acao?.tipo;
  if (tipo === "defender") {
    ator.def = true;
    return { tipo: "defender", de: ator.uid };
  }
  if (tipo === "atacar") {
    const alvo = alvoValido(b, ator, acao.alvo);
    return { tipo: "atacar", de: ator.uid, alvos: [golpear(s, ator, alvo, 1)] };
  }
  if (tipo === "poder") {
    if (ator.poder) return { erro: "O poder já foi usado nesta batalha" };
    const id = FICHAS[ator.tipo].poder, P = PODERES[id];
    ator.poder = true;
    const ev = { tipo: "poder", de: ator.uid, poder: id, alvos: [] };
    if (id === "estocada") ev.alvos.push(golpear(s, ator, alvoValido(b, ator, acao.alvo), P.mult));
    else if (id === "galope") {
      for (let g = 0; g < P.golpes; g++) {
        const inimigos = vivos(b, oposta(ator.cor));
        if (!inimigos.length) break;
        ev.alvos.push(golpear(s, ator, inimigos[Math.floor(rand(s) * inimigos.length)], P.mult));
      }
    } else if (id === "bombarda" || id === "tempestade") {
      for (const alvo of vivos(b, oposta(ator.cor))) ev.alvos.push(golpear(s, ator, alvo, P.mult));
    } else if (id === "luz") {
      const ferido = vivos(b, ator.cor).sort((x, y) => x.hp / x.hpMax - y.hp / y.hpMax)[0];
      ev.alvos.push(curar(ferido, ferido.hpMax * P.cura));
    } else if (id === "grito") {
      for (const a of vivos(b, ator.cor)) { a.buff = P.buff; ev.alvos.push({ ...curar(a, a.hpMax * P.cura), buff: true }); }
    }
    return ev;
  }
  return { erro: "Ação inválida" };
}

/** Passa a vez para a próxima peça viva (nova rodada quando todas agiram). */
function avancar(b) {
  do { b.i++; } while (b.i < b.ordem.length && b.u[b.ordem[b.i]].hp <= 0);
  if (b.i >= b.ordem.length) novaRodada(b);
}

/* ----------------------------------------------------- aplicar no tabuleiro */

/** Monta o FEN depois de uma captura/batalha resolvida "na mão". */
function fenDepois(c, corQueJogou) {
  const t = c.fen().split(" ");
  t[1] = LETRA[oposta(corQueJogou)];
  t[3] = "-";
  t[4] = "0";
  if (corQueJogou === "pretas") t[5] = String(+t[5] + 1);
  return t.join(" ");
}

/** Captura simples (sem confronto): o lance do xadrez acontece como sempre. */
function capturaDireta(s, m) {
  const c = novoChess(s.fen);
  const feito = c.move({ from: m.from, to: m.to, promotion: m.promotion });
  moverUnidades(s.uni, feito);
  s.fen = c.fen();
  s.hist.push(feito.san);
  if (m.captured === "k") s.fim = { tipo: "regicidio", vencedor: COR[m.color] };
  return { de: m.from, para: m.to, san: feito.san, captura: true, ...(m.promotion ? { promocao: m.promotion } : {}) };
}

/** Fim da batalha: tira os mortos do tabuleiro, guarda a vida dos vivos e completa (ou não) a captura. */
function concluirBatalha(s, b) {
  const venceu = vivos(b, b.atacante).length ? b.atacante : oposta(b.atacante);
  b.fim = { vencedor: venceu };
  b.log.push({ tipo: "fim", vencedor: venceu });

  const c = novoChess(s.fen);
  for (const x of b.u) {
    if (x.hp <= 0) { c.remove(x.casa); delete s.uni[x.casa]; } else s.uni[x.casa].hp = x.hp;
  }
  const lider = b.u.find((x) => x.lider && x.cor === b.atacante);
  const capturou = venceu === b.atacante && lider.hp > 0;
  if (capturou) {
    const tipo = b.promocao || lider.tipo;
    c.remove(b.de);
    c.remove(b.para);
    c.put({ type: tipo, color: LETRA[b.atacante] }, b.para);
    const u = s.uni[b.de];
    delete s.uni[b.de];
    if (b.promocao) u.hp = FICHAS[b.promocao].hp;
    s.uni[b.para] = u;
  }
  s.fen = fenDepois(c, b.atacante);
  const san = `${b.san.replace(/[+#]$/, "")}⚔${capturou ? "✔" : "✖"}`;
  s.hist.push(san);

  const reiMorto = b.u.find((x) => x.tipo === "k" && x.hp <= 0);
  if (reiMorto) s.fim = { tipo: "regicidio", vencedor: oposta(reiMorto.cor) };

  s.pend = null;
  s.ultima = b;
  return {
    de: b.de, para: b.para, san, captura: true,
    ...(capturou && b.promocao ? { promocao: b.promocao } : {}),
    batalha: { id: b.id, venceu: venceu === b.atacante ? "atacante" : "defensor", capturou },
  };
}

/* ================================================================ interface */

export const RPG = {
  info: { id: "rpg", nome: "Xadrez RPG", colunas: 8, linhas: 8 },

  estadoInicial() {
    const c = new Chess();
    const uni = {};
    let n = 0;
    for (const linha of c.board()) for (const p of linha) {
      if (p) uni[p.square] = { id: `${p.color}${p.type}${++n}`, hp: FICHAS[p.type].hp };
    }
    const seed = (Math.random() * 2 ** 32) >>> 0;
    return congelar({
      v: 1, fen: c.fen(), uni,
      contra: { brancas: RG.CONTRA_INICIAL, pretas: RG.CONTRA_INICIAL },
      inv: { brancas: 0, pretas: 0 },
      seed, hist: [], pend: null, ultima: null, fim: null, nb: 0,
    });
  },

  jogadasLegais(estado, casa) {
    if (estado.pend || estado.fim) return [];
    const porDestino = new Map();
    for (const m of chessDe(estado).moves({ square: casa, verbose: true })) {
      if (porDestino.has(m.to)) continue;
      porDestino.set(m.to, {
        de: m.from, para: m.to, captura: Boolean(m.captured), promocao: Boolean(m.promotion),
        opcoesPromocao: m.promotion ? ["q", "r", "b", "n"] : undefined,
      });
    }
    return [...porDestino.values()];
  },

  /**
   * Lance normal → aplica na hora. Captura → conta a investida e, se o
   * defensor tiver contra-ataque, abre a decisão de confronto (pend) e devolve
   * o lance com pendente:true (o lance só "acontece" depois da resposta).
   */
  aplicar(estado, jogada) {
    if (!jogada?.de || !jogada?.para) return { erro: "Jogada malformada" };
    if (estado.fim) return { erro: "A partida já terminou" };
    if (estado.pend) return { erro: "Há um confronto em andamento" };
    const m = acharJogada(novoChess(estado.fen), jogada);
    if (!m) return { erro: "Jogada ilegal" };
    const s = copiar(estado);
    s.ultima = null;
    const cor = COR[m.color];

    if (!m.captured) {
      const c = novoChess(s.fen);
      const feito = c.move({ from: m.from, to: m.to, promotion: m.promotion });
      moverUnidades(s.uni, feito);
      s.fen = c.fen();
      s.hist.push(feito.san);
      const lance = { de: m.from, para: m.to, san: feito.san, captura: false, ...(m.promotion ? { promocao: m.promotion } : {}) };
      return { estado: congelar(s), lance };
    }

    // Investida! Conta para o próximo contra-ataque.
    s.inv[cor]++;
    const ganhouContra = s.inv[cor] % RG.INVESTIDAS_POR_CONTRA === 0;
    if (ganhouContra) s.contra[cor]++;
    const defensor = oposta(cor);

    if (s.contra[defensor] > 0) {
      const c = chessDe(estado);
      s.pend = {
        tipo: "confronto", cor: defensor, atacante: cor,
        de: m.from, para: m.to, alvo: casaAtacada(m), promocao: m.promotion || null, san: m.san,
        equipes: montarEquipes(c, s.uni, m),
      };
      return { estado: congelar(s), lance: { de: m.from, para: m.to, san: m.san, captura: true, pendente: true, ganhouContra } };
    }
    const lance = capturaDireta(s, m);
    lance.ganhouContra = ganhouContra;
    return { estado: congelar(s), lance };
  },

  /** O que falta resolver antes do próximo lance: null, decisão de confronto ou batalha. */
  pendencia(estado) {
    const p = estado.pend;
    if (!p) return null;
    if (p.tipo === "batalha") return { tipo: "batalha", cor: daVez(p.b).cor, batalha: p.b };
    return p;
  },

  /**
   * Resposta de quem a pendência espera:
   *   confronto → { confrontar: bool }
   *   batalha   → { tipo: "atacar"|"poder"|"defender", alvo?: uid }
   * Devolve { estado, lance? (quando o lance se completa), evento? } ou { erro }.
   */
  responder(estado, resposta, cor) {
    const p = RPG.pendencia(estado);
    if (!p) return { erro: "Não há nada para responder" };
    if (p.cor !== cor) return { erro: "Não é a sua vez" };
    const s = copiar(estado);

    if (p.tipo === "confronto") {
      if (!resposta?.confrontar) {
        const m = acharJogada(novoChess(s.fen), { de: p.de, para: p.para, promocao: p.promocao });
        s.pend = null;
        const lance = capturaDireta(s, m);
        return { estado: congelar(s), lance };
      }
      s.contra[cor]--;
      s.pend = { tipo: "batalha", b: criarBatalha(s, p) };
      return { estado: congelar(s) };
    }

    const b = s.pend.b;
    const ev = agir(s, b, resposta);
    if (ev.erro) return { erro: ev.erro };
    b.log.push(ev);
    if (!vivos(b, "brancas").length || !vivos(b, "pretas").length) {
      const lance = concluirBatalha(s, b);
      return { estado: congelar(s), lance, evento: ev };
    }
    avancar(b);
    return { estado: congelar(s), evento: ev };
  },

  /** Decisão simples do bot (confronto e ações na batalha). */
  respostaBot(estado, cor) {
    const p = RPG.pendencia(estado);
    if (!p || p.cor !== cor) return null;
    if (p.tipo === "confronto") {
      const soma = (lista) => lista.reduce((t, e) => t + forca(e.tipo, e.hp), 0);
      const meu = soma(p.equipes.defensores), dele = soma(p.equipes.atacantes);
      const alvo = p.equipes.defensores[0];
      const valioso = ["q", "r"].includes(alvo.tipo) || (alvo.tipo !== "p" && estado.contra[cor] > 1);
      return { confrontar: meu >= dele * 0.9 || (valioso && meu >= dele * 0.55) };
    }
    const b = p.batalha, ator = daVez(b);
    const inimigos = vivos(b, oposta(cor)), aliados = vivos(b, cor);
    const P = PODERES[FICHAS[ator.tipo].poder];
    const maisFraco = [...inimigos].sort((x, y) => x.hp - y.hp)[0];
    if (!ator.poder) {
      const id = FICHAS[ator.tipo].poder;
      const ferido = aliados.some((a) => a.hp / a.hpMax < 0.5);
      if (id === "luz" && ferido) return { tipo: "poder" };
      if (id === "grito" && (aliados.length > 1 || ferido)) return { tipo: "poder" };
      if ((id === "bombarda" || id === "tempestade") && inimigos.length > 1) return { tipo: "poder" };
      if (id === "galope" || (id === "estocada" && maisFraco.hp > ator.atk)) return { tipo: "poder", alvo: maisFraco.uid };
      if (P.mult && inimigos.length === 1 && maisFraco.hp > ator.atk) return { tipo: "poder", alvo: maisFraco.uid };
    }
    // Sozinho, muito ferido e o inimigo bate forte: segura o golpe.
    if (aliados.length === 1 && ator.hp < Math.max(...inimigos.map((x) => x.atk)) * 0.9 && maisFraco.hp > ator.atk * 1.2) {
      return { tipo: "defender" };
    }
    return { tipo: "atacar", alvo: maisFraco.uid };
  },

  resultado(estado) {
    if (estado.fim) return estado.fim;
    if (estado.pend) return null;
    const c = chessDe(estado);
    if (c.isCheckmate()) return { tipo: "xequeMate", vencedor: c.turn() === "w" ? "pretas" : "brancas" };
    if (c.isStalemate()) return { tipo: "afogamento", vencedor: null };
    if (c.isInsufficientMaterial()) return { tipo: "materialInsuficiente", vencedor: null };
    if (c.isDrawByFiftyMoves()) return { tipo: "cinquentaLances", vencedor: null };
    return null;
  },

  serializar(estado) { return JSON.stringify(estado); },
  desserializar(texto) {
    const s = JSON.parse(texto);
    novoChess(s.fen); // valida o FEN já aqui
    return congelar(s);
  },

  pecas(estado) {
    const mapa = {};
    for (const linha of chessDe(estado).board()) for (const p of linha) {
      if (!p) continue;
      const f = FICHAS[p.type];
      mapa[p.square] = { cor: COR[p.color], tipo: p.type, hp: estado.uni[p.square]?.hp ?? f.hp, hpMax: f.hp };
    }
    return mapa;
  },

  vezDe(estado) { return COR[chessDe(estado).turn()]; },

  casaEmXeque(estado) {
    const c = chessDe(estado);
    if (estado.fim || !c.inCheck()) return null;
    return c.findPiece({ type: "k", color: c.turn() })[0] || null;
  },

  historico(estado) { return estado.hist; },

  /** Batalha em andamento ou a última que terminou (para a tela de batalha). */
  batalha(estado) {
    return estado.pend?.tipo === "batalha" ? estado.pend.b : estado.ultima || null;
  },

  /** Informações extras para o painel (contra-ataques e progresso). */
  extras(estado) {
    return { contra: estado.contra, inv: estado.inv, porContra: RG.INVESTIDAS_POR_CONTRA };
  },

  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
    { id: "mestre", nome: "Mestre" },
  ],

  /** Usa o motor de busca do clássico na posição atual; rei exposto é capturado na hora. */
  async jogadaBot(estado, nivel = "medio") {
    const c = chessDe(estado);
    const regicidio = c.moves({ verbose: true }).find((m) => m.captured === "k");
    if (regicidio) return { de: regicidio.from, para: regicidio.to };
    const { pedirJogada } = await import("./classicoBot.js");
    const r = await pedirJogada(JSON.stringify({ v: 1, fen: estado.fen, l: [] }), nivel);
    return r ? r.jogada : null;
  },

  temMaterialParaMate(estado, cor) {
    const restantes = Object.values(this.pecas(estado)).filter((p) => p.cor === cor && p.tipo !== "k");
    if (restantes.length === 0) return false;
    if (restantes.length === 1 && (restantes[0].tipo === "b" || restantes[0].tipo === "n")) return false;
    return true;
  },
};

/**
 * Peças internas que outras variantes "filhas" do RPG reaproveitam (ex.: o
 * Chess TPS troca só a batalha por turnos pelo tiroteio). Não use fora de js/regras/.
 */
export const internoRPG = { novoChess, acharJogada, capturaDireta, concluirBatalha, copiar, congelar };
