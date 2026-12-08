/**
 * classicoBusca.js — Motor de busca (o "cérebro" do bot) para o xadrez clássico.
 *
 * Fica dentro de js/regras/ porque usa chess.js: o resto do jogo só pede
 * regras.jogadaBot(estado, nivel) e nunca vê este arquivo.
 *
 * Técnica (clássica de motores de xadrez, em versão compacta):
 *  - Negamax com poda alfa-beta e aprofundamento iterativo (busca 1, 2, 3... lances
 *    à frente até acabar o tempo do nível).
 *  - Busca de quiescência: no fim da árvore continua olhando as capturas, para não
 *    "parar no meio de uma troca" (o famoso efeito horizonte).
 *  - Tabela de transposição (memória de posições já analisadas), lances matadores
 *    (killer moves) e heurística de histórico para ordenar os lances: quanto melhor a
 *    ordem, mais a poda corta.
 *  - Avaliação: material + tabelas de posição por peça (peão avançado, cavalo
 *    centralizado, rei protegido no meio-jogo e ativo no final) + par de bispos +
 *    "mop-up" (empurrar o rei inimigo para a borda quando está ganhando, para
 *    conseguir dar o mate).
 *
 * Desempenho: usa os métodos internos _moves/_makeMove/_undoMove do chess.js 1.4.0
 * (fazer/desfazer sem criar objetos Move públicos). É seguro porque a versão está
 * fixada em vendor/. Se trocar a versão do chess.js, rode `npm run teste`.
 */
import { Chess } from "../../vendor/chess.js";

/* ------------------------------------------------------------------ níveis */
export const NIVEIS = {
  // ruido: centipeões aleatórios somados a cada lance da raiz (erra de propósito)
  // aleatorio: chance de simplesmente jogar um lance qualquer
  // muito fácil: só as mesas online com bot (iniciante) — joga ao acaso metade das vezes
  muitoFacil: { nome: "Muito fácil", profundidade: 1, tempoMs: 150, ruido: 320, aleatorio: 0.5, quiescencia: false },
  facil:   { nome: "Fácil",   profundidade: 1,  tempoMs: 250,  ruido: 140, aleatorio: 0.18, quiescencia: false },
  medio:   { nome: "Médio",   profundidade: 3,  tempoMs: 700,  ruido: 30,  aleatorio: 0,    quiescencia: true },
  dificil: { nome: "Difícil", profundidade: 6,  tempoMs: 1600, ruido: 0,   aleatorio: 0,    quiescencia: true },
  mestre:  { nome: "Mestre",  profundidade: 20, tempoMs: 3500, ruido: 0,   aleatorio: 0,    quiescencia: true },
};

/* ------------------------------------------------------------------ avaliação */
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 1_000_000;
const INF = 2_000_000_000;

// Tabelas de posição (índice 0 = a8 … 63 = h1, do ponto de vista das brancas).
const PST = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5,
      0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30,
      -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10,
      -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5,
      0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  kMeio: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10,
      20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  kFim: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30,
      -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30,
      -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
};
const MATERIAL_ABERTURA = 2 * (2 * 320 + 2 * 330 + 2 * 500 + 900); // sem peões e reis

/** Avaliação estática em centipeões, do ponto de vista de QUEM JOGA. */
function avaliar(c) {
  const tab = c._board;
  let mg = 0;            // soma (brancas − pretas) sem o rei
  let fase = 0;          // material de peças (não peões) — mede meio-jogo × final
  let reiB = -1, reiP = -1;
  let bispos = { w: 0, b: 0 };
  let materialLado = { w: 0, b: 0 };
  for (let sq = 0; sq < 120; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = tab[sq];
    if (!p) continue;
    const idx = p.color === "w" ? (sq >> 4) * 8 + (sq & 7) : (7 - (sq >> 4)) * 8 + (sq & 7);
    if (p.type === "k") { if (p.color === "w") reiB = idx; else reiP = idx; continue; }
    const v = VAL[p.type] + PST[p.type][idx];
    materialLado[p.color] += VAL[p.type];
    if (p.type !== "p") fase += VAL[p.type];
    if (p.type === "b") bispos[p.color]++;
    mg += p.color === "w" ? v : -v;
  }
  // Rei: interpola entre a tabela de meio-jogo e a de final.
  const t = Math.min(1, fase / MATERIAL_ABERTURA);
  const rei = (i) => (i < 0 ? 0 : PST.kMeio[i] * t + PST.kFim[i] * (1 - t));
  let s = mg + rei(reiB) - rei(reiP);
  if (bispos.w >= 2) s += 30;
  if (bispos.b >= 2) s -= 30;

  // Mop-up: no final, quem está ganhando quer o rei inimigo na borda e o seu perto.
  const dif = materialLado.w - materialLado.b;
  if (t < 0.5 && Math.abs(dif) >= 300 && reiB >= 0 && reiP >= 0) {
    const ganhando = dif > 0 ? "w" : "b";
    const perdedor = ganhando === "w" ? reiP : reiB;   // índices já espelhados: só distâncias importam
    const pr = Math.floor(perdedor / 8), pc = perdedor % 8;
    const centro = Math.max(3 - pr, pr - 4) + Math.max(3 - pc, pc - 4);
    const rB = [Math.floor(reiB / 8), reiB % 8], rP = [7 - Math.floor(reiP / 8), reiP % 8]; // mesmo referencial
    const dist = Math.abs(rB[0] - rP[0]) + Math.abs(rB[1] - rP[1]);
    const bonus = (centro * 10 + (14 - dist) * 4) * (1 - t);
    s += ganhando === "w" ? bonus : -bonus;
  }
  return c._turn === "w" ? s : -s;
}

/* ------------------------------------------------------------------ busca */
const SQ = (sq) => "abcdefgh"[sq & 7] + (8 - (sq >> 4));
const EXATO = 0, INFERIOR = 1, SUPERIOR = 2;

class Busca {
  constructor(chess, nivel) {
    this.c = chess;
    this.cfg = NIVEIS[nivel] || NIVEIS.medio;
    this.tt = new Map();
    this.killers = [];
    this.historico = new Map();
    this.caminho = [];
    this.nos = 0;
    this.abortar = false;
  }

  tempoEsgotado() {
    if ((++this.nos & 1023) === 0 && Date.now() > this.prazo) this.abortar = true;
    return this.abortar;
  }

  /** Posição repetida (no caminho da busca ou já ocorrida na partida) = empate. */
  repetida() {
    const h = this.c._hash;
    if (this.c._getPositionCount(h) >= 1) return true;
    for (let i = this.caminho.length - 3; i >= 0; i -= 2) if (this.caminho[i] === h) return true;
    return false;
  }

  /** Ordem: lance da tabela > capturas (vítima valiosa, atacante barato) > promoções > killers > histórico. */
  ordenar(lances, ply, ttLance) {
    const k = this.killers[ply] || [];
    for (const m of lances) {
      let s = 0;
      if (ttLance && m.from === ttLance.from && m.to === ttLance.to && m.promotion === ttLance.promotion) s = 1e7;
      else if (m.captured) s = 1e6 + VAL[m.captured] * 10 - VAL[m.piece] / 10;
      else if (m.promotion) s = 9e5 + VAL[m.promotion];
      else if (k[0] && k[0].from === m.from && k[0].to === m.to) s = 8e5;
      else if (k[1] && k[1].from === m.from && k[1].to === m.to) s = 7e5;
      else s = this.historico.get(m.piece + m.to) || 0;
      m._ordem = s + Math.random(); // desempate aleatório = variedade entre partidas
    }
    lances.sort((a, b) => b._ordem - a._ordem);
  }

  quiescencia(alfa, beta, ply) {
    if (this.tempoEsgotado()) return 0;
    const parado = avaliar(this.c);
    if (parado >= beta) return parado;
    if (parado > alfa) alfa = parado;
    const nos = this.c._moves({ legal: false }).filter((m) => m.captured || m.promotion);
    this.ordenar(nos, ply, null);
    const eu = this.c._turn;
    for (const m of nos) {
      // Poda delta: nem ganhando essa peça chego no alfa → nem olho.
      if (!m.promotion && parado + VAL[m.captured] + 200 < alfa) continue;
      this.c._makeMove(m);
      if (this.c._isKingAttacked(eu)) { this.c._undoMove(); continue; }
      const s = -this.quiescencia(-beta, -alfa, ply + 1);
      this.c._undoMove();
      if (this.abortar) return 0;
      if (s >= beta) return s;
      if (s > alfa) alfa = s;
    }
    return alfa;
  }

  negamax(prof, alfa, beta, ply) {
    if (this.tempoEsgotado()) return 0;
    const c = this.c;
    if (ply > 0 && (c._halfMoves >= 100 || this.repetida())) return 0;
    const eu = c._turn;
    const emXeque = c._isKingAttacked(eu);
    if (emXeque) prof++; // extensão de xeque: não deixa a ameaça sumir no horizonte
    if (prof <= 0) return this.cfg.quiescencia ? this.quiescencia(alfa, beta, ply) : avaliar(c);

    const chave = c._hash;
    const tt = this.tt.get(chave);
    if (tt && tt.prof >= prof && ply > 0) {
      if (tt.tipo === EXATO) return tt.valor;
      if (tt.tipo === INFERIOR && tt.valor >= beta) return tt.valor;
      if (tt.tipo === SUPERIOR && tt.valor <= alfa) return tt.valor;
    }

    const lances = c._moves({ legal: false });
    this.ordenar(lances, ply, tt?.lance);
    const alfaOriginal = alfa;
    let melhor = -INF, melhorLance = null, legais = 0;
    for (const m of lances) {
      c._makeMove(m);
      if (c._isKingAttacked(eu)) { c._undoMove(); continue; }
      legais++;
      this.caminho.push(c._hash);
      const s = -this.negamax(prof - 1, -beta, -alfa, ply + 1);
      this.caminho.pop();
      c._undoMove();
      if (this.abortar) return 0;
      if (s > melhor) { melhor = s; melhorLance = m; }
      if (s > alfa) alfa = s;
      if (alfa >= beta) {
        if (!m.captured) {
          const k = this.killers[ply] || (this.killers[ply] = []);
          if (!k[0] || k[0].from !== m.from || k[0].to !== m.to) { k[1] = k[0]; k[0] = m; }
          this.historico.set(m.piece + m.to, (this.historico.get(m.piece + m.to) || 0) + prof * prof);
        }
        break;
      }
    }
    if (legais === 0) return emXeque ? -MATE + ply : 0; // mate ou afogamento

    if (this.tt.size > 300_000) this.tt.clear();
    this.tt.set(chave, {
      prof, valor: melhor, lance: melhorLance,
      tipo: melhor <= alfaOriginal ? SUPERIOR : melhor >= beta ? INFERIOR : EXATO,
    });
    return melhor;
  }

  /** Lances legais da raiz. */
  legaisRaiz() {
    const eu = this.c._turn;
    return this.c._moves({ legal: false }).filter((m) => {
      this.c._makeMove(m);
      const ok = !this.c._isKingAttacked(eu);
      this.c._undoMove();
      return ok;
    });
  }

  /**
   * Raiz. Níveis com ruído avaliam CADA lance com janela cheia (para poder
   * somar o erro proposital); os fortes usam alfa-beta normal.
   */
  raiz(lances, prof) {
    const comRuido = this.cfg.ruido > 0;
    let alfa = -INF, melhor = null, melhorValor = -INF;
    for (const m of lances) {
      this.c._makeMove(m);
      this.caminho.push(this.c._hash);
      let s = -this.negamax(prof - 1, -INF, comRuido ? INF : -alfa, 1);
      this.caminho.pop();
      this.c._undoMove();
      if (this.abortar) break;
      if (comRuido) s += (Math.random() * 2 - 1) * this.cfg.ruido;
      if (s > melhorValor) { melhorValor = s; melhor = m; }
      if (s > alfa) alfa = s;
    }
    return { melhor, valor: melhorValor };
  }

  pensar() {
    const lances = this.legaisRaiz();
    if (!lances.length) return null;
    if (lances.length === 1) return { lance: lances[0], prof: 0, valor: 0 };
    if (Math.random() < this.cfg.aleatorio) {
      return { lance: lances[Math.floor(Math.random() * lances.length)], prof: 0, valor: 0 };
    }
    this.prazo = Date.now() + this.cfg.tempoMs;
    this.ordenar(lances, 0, null);
    let resposta = { lance: lances[0], prof: 0, valor: 0 };
    for (let prof = 1; prof <= this.cfg.profundidade; prof++) {
      const r = this.raiz(lances, prof);
      if (r.melhor && (!this.abortar || r.melhor === lances[0] || r.valor > resposta.valor)) {
        resposta = { lance: r.melhor, prof, valor: r.valor };
      }
      if (this.abortar) break;
      // Próxima iteração começa pelo melhor lance desta (poda muito mais).
      lances.splice(lances.indexOf(r.melhor), 1);
      lances.unshift(r.melhor);
      if (Math.abs(r.valor) > MATE - 1000) break; // achou mate: não precisa ir mais fundo
    }
    return resposta;
  }
}

/**
 * Escolhe a jogada do bot.
 * @param {string} serializado  estado do Clássico (Classico.serializar)
 * @param {string} nivel        "facil" | "medio" | "dificil" | "mestre"
 * @returns {{jogada:{de,para,promocao?}, info:{profundidade, nos, avaliacao}}|null}
 */
export function escolherJogada(serializado, nivel = "medio") {
  const d = JSON.parse(serializado);
  const c = new Chess(d.fen);
  for (const l of d.l || []) c.move({ from: l.de, to: l.para, promotion: l.promocao });
  const busca = new Busca(c, nivel);
  const r = busca.pensar();
  if (!r) return null;
  const m = r.lance;
  const jogada = { de: SQ(m.from), para: SQ(m.to) };
  if (m.promotion) jogada.promocao = m.promotion;
  return { jogada, info: { profundidade: r.prof, nos: busca.nos, avaliacao: Math.round(r.valor) } };
}
