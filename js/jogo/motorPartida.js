/**
 * motorPartida.js — O "árbitro" de UMA partida: tabuleiro + relógio + resultado.
 *
 * É a peça que roda na autoridade: no modo local roda no próprio navegador;
 * no modo online (Etapa 2) roda SÓ no host, que valida cada jogada aqui e
 * transmite o resultado. Não conhece rede nem UI, e fala com as regras apenas
 * pela interface (obterRegras) — nunca com chess.js.
 *
 * Tipos de resultado (além dos que vêm das regras):
 *   "tempo" | "tempoSemMaterial" (tempo acabou mas o adversário não pode dar mate → empate)
 *   "desistencia" | "acordo" | "abandono"
 *
 * Pendências (variantes como o Xadrez RPG): um lance pode ficar "pendente"
 * esperando uma resposta (decidir o confronto, agir na batalha). Enquanto
 * houver pendência o relógio fica PARADO — ninguém perde tempo de xadrez
 * lutando — e nenhum lance novo é aceito. Quem responde chama responder().
 */
import { obterRegras } from "../regras/index.js";
import { corOposta } from "../regras/interface.js";
import * as R from "./relogio.js";

export class MotorPartida {
  /**
   * @param {object} o
   * @param {string} o.regrasId  id da variante ("classico")
   * @param {string} o.tempo     controle de tempo, ex. "10+5" ou "livre"
   */
  constructor({ regrasId, tempo }) {
    this.regras = obterRegras(regrasId);
    this.regrasId = regrasId;
    this.tempo = tempo;
    this.estado = this.regras.estadoInicial();
    this.relogio = R.criarRelogio(tempo);
    this.resultado = null;
    this.lances = []; // lances com detalhes (de, para, san...) para destacar o último
    // Estados anteriores a cada lance (só local: serve para o "desfazer" contra o bot).
    this.pilha = [];
  }

  /** O que a variante espera antes do próximo lance (null = nada). */
  get pendencia() { return this.regras.pendencia?.(this.estado) || null; }

  get vezDe() { return this.regras.vezDe(this.estado); }

  /** "cor" pode jogar agora? (Rodada simultânea: qualquer um que ainda não confirmou.) */
  podeJogar(cor) { return this.regras.podeJogar ? this.regras.podeJogar(this.estado, cor) : cor === this.vezDe; }
  get ultimoLance() { return this.lances[this.lances.length - 1] || null; }

  /**
   * Tenta aplicar a jogada de "cor". Valida vez, fim de jogo e legalidade.
   * @returns {{ok:true, lance}|{ok:false, erro:string}}
   */
  jogar(jogada, cor, agora = Date.now()) {
    if (this.resultado) return { ok: false, erro: "A partida já terminou" };
    if (this.verificarTempo(agora)) return { ok: false, erro: "Tempo esgotado" };
    if (this.pendencia) return { ok: false, erro: "Termine o confronto primeiro" };
    if (!this.podeJogar(cor)) return { ok: false, erro: this.regras.simultaneo ? "Você já confirmou" : "Não é a sua vez" };

    const r = this.regras.aplicar(this.estado, jogada, cor);
    if (r.erro) return { ok: false, erro: r.erro };

    this.pilha.push({ estado: this.estado, nLances: this.lances.length });
    this.estado = r.estado;
    this.relogio = this.regras.simultaneo
      ? R.aposPlano(this.relogio, cor, agora, { proximo: this.vezDe, ambos: Boolean(this.regras.ambosJogam?.(this.estado)) })
      : R.aposLance(this.relogio, cor, agora);
    if (r.lance.pendente) {
      // Lance aguardando resposta (ex.: confronto): relógio parado até resolver.
      this.relogio = R.pausar(this.relogio, agora);
      return { ok: true, lance: r.lance, pendente: true };
    }
    this.lances.push(r.lance);

    const fim = this.regras.resultado(this.estado);
    if (fim) this.encerrar(fim, agora);
    return { ok: true, lance: r.lance };
  }

  /**
   * Responde a pendência atual (decisão de confronto, ação na batalha).
   * @returns {{ok:true, lance?, evento?}|{ok:false, erro}}
   */
  responder(resposta, cor, agora = Date.now()) {
    if (this.resultado) return { ok: false, erro: "A partida já terminou" };
    const p = this.pendencia;
    if (!p) return { ok: false, erro: "Não há nada para responder" };
    if (p.cor !== cor) return { ok: false, erro: "Não é a sua vez" };
    const r = this.regras.responder(this.estado, resposta, cor);
    if (r.erro) return { ok: false, erro: r.erro };
    this.estado = r.estado;
    if (r.lance) this.lances.push(r.lance);
    if (!this.pendencia) {
      this.relogio = R.retomar(this.relogio, agora); // volta a correr para quem tem a vez
      const fim = this.regras.resultado(this.estado);
      if (fim) this.encerrar(fim, agora);
    }
    return { ok: true, lance: r.lance || null, evento: r.evento || null };
  }

  /** Confere bandeira caída. Chame periodicamente. Devolve o resultado se acabou. */
  verificarTempo(agora = Date.now()) {
    if (this.resultado) return this.resultado;
    const cor = R.corSemTempo(this.relogio, agora);
    if (!cor) return null;
    const adversario = corOposta(cor);
    // FIDE: se o adversário não tem material para dar mate, é empate.
    const fim = this.regras.temMaterialParaMate(this.estado, adversario)
      ? { tipo: "tempo", vencedor: adversario }
      : { tipo: "tempoSemMaterial", vencedor: null };
    this.encerrar(fim, agora);
    return fim;
  }

  desistir(cor, agora = Date.now()) {
    if (!this.resultado) this.encerrar({ tipo: "desistencia", vencedor: corOposta(cor) }, agora);
    return this.resultado;
  }

  empatarPorAcordo(agora = Date.now()) {
    if (!this.resultado) this.encerrar({ tipo: "acordo", vencedor: null }, agora);
    return this.resultado;
  }

  abandono(cor, agora = Date.now()) {
    if (!this.resultado) this.encerrar({ tipo: "abandono", vencedor: corOposta(cor) }, agora);
    return this.resultado;
  }

  /**
   * Volta "qtd" lances (usado no modo contra o bot). Reconstrói o estado
   * reaplicando os lances desde o início — só pela interface Regras.
   * Os tempos do relógio ficam como estão; só a vez é devolvida.
   */
  desfazer(qtd = 1, agora = Date.now()) {
    let n;
    if (this.pilha.length >= qtd) {
      // Volta para a foto tirada antes do lance (funciona até com batalhas e sorte).
      const alvo = this.pilha[this.pilha.length - qtd];
      this.pilha.length -= qtd;
      this.estado = alvo.estado;
      n = alvo.nLances;
    } else {
      n = Math.max(0, this.lances.length - qtd);
      let estado = this.regras.estadoInicial();
      for (const l of this.lances.slice(0, n)) estado = this.regras.aplicar(estado, l).estado;
      this.estado = estado;
      this.pilha = [];
    }
    this.lances = this.lances.slice(0, n);
    this.resultado = null;
    this.relogio = { ...R.pausar(this.relogio, agora), vezDe: this.vezDe, ambos: Boolean(this.regras.ambosJogam?.(this.estado)) };
    this.relogio = n === 0 ? { ...this.relogio, iniciado: false } : R.retomar(this.relogio, agora);
  }

  pausarRelogio(agora = Date.now()) { this.relogio = R.pausar(this.relogio, agora); }
  retomarRelogio(agora = Date.now()) { if (!this.resultado && !this.pendencia) this.relogio = R.retomar(this.relogio, agora); }

  encerrar(resultado, agora) {
    this.resultado = resultado;
    this.relogio = R.pausar(this.relogio, agora);
  }

  /** Visão pronta para a UI (genérica: só usa a interface Regras). */
  visao() {
    return {
      pecas: this.regras.pecas(this.estado),
      vezDe: this.vezDe,
      xeque: this.regras.casaEmXeque(this.estado),
      historico: this.regras.historico(this.estado),
      ultimoLance: this.ultimoLance,
      resultado: this.resultado,
      pendencia: this.pendencia,
      extras: this.regras.extras?.(this.estado) || null,
    };
  }

  /** Estado completo em JSON (vai para todos os participantes na Etapa 2). */
  serializar() {
    return {
      regras: this.regrasId,
      tempo: this.tempo,
      tabuleiro: this.regras.serializar(this.estado),
      lances: this.lances,
      relogio: this.relogio,
      resultado: this.resultado,
    };
  }

  static desserializar(d) {
    const m = new MotorPartida({ regrasId: d.regras, tempo: d.tempo });
    m.estado = m.regras.desserializar(d.tabuleiro);
    m.lances = d.lances || [];
    m.relogio = d.relogio;
    m.resultado = d.resultado || null;
    return m;
  }
}

/** Texto amigável para um resultado. */
export function textoResultado(res) {
  if (!res) return "";
  const v = res.vencedor === "brancas" ? "Brancas vencem" : res.vencedor === "pretas" ? "Pretas vencem" : "Empate";
  const motivo = {
    xequeMate: "por xeque-mate",
    afogamento: "por afogamento",
    repeticao: "por repetição tripla",
    cinquentaLances: "pela regra dos 50 lances",
    materialInsuficiente: "por material insuficiente",
    tempo: "por tempo",
    tempoSemMaterial: "— tempo esgotado, mas sem material para mate",
    desistencia: "por desistência",
    acordo: "por acordo",
    abandono: "por abandono",
    regicidio: "— o rei caiu em batalha",
    reiCapturado: "— o rei foi capturado na névoa",
    explodido: "— o rei foi pelos ares 💥",
    esmagado: "— o rei foi esmagado pela muralha",
    explosaoDupla: "— os dois reis explodiram juntos",
    reiDerrubado: "— o rei levou 3 golpes ⚔",
    clashDuplo: "— os dois reis caíram na mesma rodada",
    limiteRodadas: "— fim das rodadas: vence quem tem mais vida",
    cancelada: "— o host encerrou a sala",
  }[res.tipo] || "";
  return `${v} ${motivo}`.trim();
}

export const TITULO_RESULTADO = {
  xequeMate: "Xeque-mate!",
  afogamento: "Afogamento!",
  repeticao: "Repetição tripla",
  cinquentaLances: "Regra dos 50 lances",
  materialInsuficiente: "Material insuficiente",
  tempo: "Tempo esgotado!",
  tempoSemMaterial: "Tempo esgotado",
  desistencia: "Desistência",
  acordo: "Empate combinado",
  abandono: "Abandono",
  regicidio: "O rei caiu!",
  reiCapturado: "Rei capturado!",
  explodido: "BOOM! 💥",
  esmagado: "Esmagado!",
  explosaoDupla: "Explosão dupla!",
  reiDerrubado: "Rei derrubado!",
  clashDuplo: "Queda dupla!",
  limiteRodadas: "Fim das rodadas",
  cancelada: "Partida cancelada",
};
