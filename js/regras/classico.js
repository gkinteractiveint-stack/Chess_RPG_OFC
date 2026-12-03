/**
 * classico.js — Xadrez clássico (FIDE) implementado com chess.js por trás
 * da interface Regras (ver interface.js). É o ÚNICO arquivo que importa chess.js.
 *
 * Decisão importante — como o estado é guardado:
 *   Estado = { fenInicial, lances: [{de, para, promocao?}] }
 *   Guardar só o FEN atual perderia o histórico, e aí a repetição tripla
 *   não poderia ser detectada depois de serializar/migrar de host.
 *   Com a lista de lances, qualquer participante reconstrói a partida exata.
 *   Para não recalcular tudo a cada consulta, cada Estado tem uma instância
 *   Chess em cache (WeakMap) — o cache nunca vai para a rede.
 */
import { Chess } from "../../vendor/chess.js";

const ID_COR = { w: "brancas", b: "pretas" };
const FEN_PADRAO = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Cache Estado → instância Chess já posicionada naquele estado. */
const cache = new WeakMap();

/** Cria um estado congelado (imutável) a partir do FEN inicial e dos lances. */
function criarEstado(fenInicial, lances, chess) {
  const estado = Object.freeze({ fenInicial, lances: Object.freeze(lances) });
  if (chess) cache.set(estado, chess);
  return estado;
}

/** Devolve (ou reconstrói) a instância Chess correspondente ao estado. */
function chessDe(estado) {
  let chess = cache.get(estado);
  if (!chess) {
    chess = new Chess(estado.fenInicial);
    for (const l of estado.lances) chess.move({ from: l.de, to: l.para, promotion: l.promocao });
    cache.set(estado, chess);
  }
  return chess;
}

/** Cópia independente da instância (chess.js é mutável; o Estado não pode ser). */
function clonarChess(estado) {
  const original = chessDe(estado);
  const copia = new Chess(estado.fenInicial);
  for (const m of original.history({ verbose: true })) {
    copia.move({ from: m.from, to: m.to, promotion: m.promotion });
  }
  return copia;
}

export const Classico = {
  info: { id: "classico", nome: "Clássico", colunas: 8, linhas: 8 },

  estadoInicial(fen = FEN_PADRAO) {
    return criarEstado(fen, [], new Chess(fen));
  },

  jogadasLegais(estado, casa) {
    const chess = chessDe(estado);
    const movs = chess.moves({ square: casa, verbose: true });
    // chess.js devolve 4 jogadas por promoção (q, r, b, n): agrupamos em uma só.
    const porDestino = new Map();
    for (const m of movs) {
      if (porDestino.has(m.to)) continue;
      porDestino.set(m.to, {
        de: m.from,
        para: m.to,
        captura: Boolean(m.captured),
        promocao: Boolean(m.promotion),
        opcoesPromocao: m.promotion ? ["q", "r", "b", "n"] : undefined,
      });
    }
    return [...porDestino.values()];
  },

  aplicar(estado, jogada) {
    if (!jogada || !jogada.de || !jogada.para) return { erro: "Jogada malformada" };
    const chess = clonarChess(estado);
    let m;
    try {
      m = chess.move({ from: jogada.de, to: jogada.para, promotion: jogada.promocao || "q" });
    } catch {
      return { erro: "Jogada ilegal" };
    }
    const lance = { de: m.from, para: m.to, san: m.san, captura: Boolean(m.captured) };
    if (m.promotion) lance.promocao = m.promotion;
    const novo = criarEstado(estado.fenInicial, [...estado.lances, {
      de: m.from, para: m.to, ...(m.promotion ? { promocao: m.promotion } : {}),
    }], chess);
    return { estado: novo, lance };
  },

  resultado(estado) {
    const c = chessDe(estado);
    if (c.isCheckmate()) {
      // Quem está "na vez" levou mate; o outro venceu.
      return { tipo: "xequeMate", vencedor: c.turn() === "w" ? "pretas" : "brancas" };
    }
    if (c.isStalemate()) return { tipo: "afogamento", vencedor: null };
    if (c.isInsufficientMaterial()) return { tipo: "materialInsuficiente", vencedor: null };
    if (c.isThreefoldRepetition()) return { tipo: "repeticao", vencedor: null };
    if (c.isDrawByFiftyMoves()) return { tipo: "cinquentaLances", vencedor: null };
    return null;
  },

  serializar(estado) {
    return JSON.stringify({ v: 1, fen: estado.fenInicial, l: estado.lances });
  },

  desserializar(texto) {
    const d = JSON.parse(texto);
    const estado = criarEstado(d.fen, d.l || []);
    chessDe(estado); // valida já: se algum lance for ilegal, lança erro aqui
    return estado;
  },

  pecas(estado) {
    const mapa = {};
    const tab = chessDe(estado).board(); // [linha 8..1][coluna a..h]
    for (const linha of tab) {
      for (const p of linha) {
        if (p) mapa[p.square] = { cor: ID_COR[p.color], tipo: p.type };
      }
    }
    return mapa;
  },

  vezDe(estado) {
    return ID_COR[chessDe(estado).turn()];
  },

  casaEmXeque(estado) {
    const c = chessDe(estado);
    if (!c.inCheck()) return null;
    const [casa] = c.findPiece({ type: "k", color: c.turn() });
    return casa || null;
  },

  historico(estado) {
    return chessDe(estado).history();
  },

  /** Níveis do bot (os parâmetros de cada um ficam em classicoBusca.js). */
  niveisBot: [
    { id: "facil", nome: "Fácil" },
    { id: "medio", nome: "Médio" },
    { id: "dificil", nome: "Difícil" },
    { id: "mestre", nome: "Mestre" },
  ],

  /**
   * Bot: motor alfa-beta próprio rodando num Web Worker.
   * O import é dinâmico: quem nunca joga contra o bot não baixa o motor.
   */
  async jogadaBot(estado, nivel = "medio") {
    const { pedirJogada } = await import("./classicoBot.js");
    const r = await pedirJogada(this.serializar(estado), nivel);
    return r ? r.jogada : null;
  },

  temMaterialParaMate(estado, cor) {
    // Regra FIDE simplificada: só rei, ou rei + um único bispo/cavalo, não dá mate.
    const restantes = Object.values(this.pecas(estado))
      .filter((p) => p.cor === cor && p.tipo !== "k");
    if (restantes.length === 0) return false;
    if (restantes.length === 1 && (restantes[0].tipo === "b" || restantes[0].tipo === "n")) return false;
    return true;
  },
};
