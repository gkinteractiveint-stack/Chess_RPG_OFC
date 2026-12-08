/**
 * clienteSala.js — O lado de CADA participante (inclusive o host, via loopback).
 *
 *  • guarda a réplica completa do estado da sala (útil para a migração de host);
 *  • aplica estadoDelta só se a "base" bater com a versão local — se pulou uma
 *    versão, pede o estado completo ao host;
 *  • transforma cliques em INTENÇÕES (jogar, sentar, desistir...) e envia ao host;
 *  • mede a latência com ping/pong.
 *
 * Eventos: "estado"(campos|null), "rejeitada"(motivo), "aviso"(texto, nivel, grupo?),
 *          "chat"(msg), "latencia"(ms), "desconectado"(), "chamada"({prazoMs, cor}),
 *          "tt"(msg) (Chess TPS: tiroteio ao vivo), "torcida"({de, nome, cor})
 */
import { CONFIG } from "../config.js";
import { MSG } from "../rede/protocolo.js";
import { ancorarRelogio, corDe, posicaoNaFila } from "./estadoSala.js";

export class ClienteSala {
  /** @param {{transporte, meuId:string, meuNome:string, saldo?:()=>number}} o  saldo: fichas na carteira (salas com aposta) */
  constructor({ transporte, meuId, meuNome, saldo = null }) {
    this.t = transporte;
    this.meuId = meuId;
    this.meuNome = meuNome;
    this.saldo = saldo;
    this.estado = null;
    this.latencia = null;
    this._ouvintes = {};
  }

  on(evento, fn) { (this._ouvintes[evento] ||= []).push(fn); return this; }
  emitir(evento, ...a) { for (const fn of this._ouvintes[evento] || []) { try { fn(...a); } catch (e) { console.error(e); } } }

  get tipoConexao() { return this.t.tipo; }
  get minhaCor() { return corDe(this.estado, this.meuId); }
  get souHost() { return this.estado?.hostId === this.meuId; }
  /** 1, 2, 3… se estou na fila; 0 se não. */
  get minhaPosicaoFila() { return posicaoNaFila(this.estado, this.meuId); }
  /** A chamada aberta é para mim? */
  get fuiChamado() { return this.estado?.chamada?.id === this.meuId; }

  /** Conecta e espera o primeiro estado completo. */
  iniciar(timeoutMs = 15000) {
    return new Promise((resolver, rejeitar) => {
      const t = setTimeout(() => rejeitar(new Error("O host não respondeu")), timeoutMs);
      this._pronto = () => { clearTimeout(t); resolver(this); };
      this._recusado = (motivo) => { clearTimeout(t); rejeitar(new Error(motivo)); };
      this.t.on("mensagem", (m) => this.tratar(m));
      this.t.on("fechar", () => {
        clearTimeout(t);
        clearInterval(this.pinger);
        if (!this.estado) rejeitar(new Error("Conexão fechada"));
        else this.emitir("desconectado");
      });
      this.enviar({ tipo: MSG.HELLO, id: this.meuId, nome: this.meuNome, moedas: this.saldo?.() ?? 0 });
      this.pinger = setInterval(() => this.enviar({ tipo: MSG.PING, t: Date.now() }), CONFIG.PING_MS);
      this.enviar({ tipo: MSG.PING, t: Date.now() });
    });
  }

  enviar(msg) { this.t.enviar(msg); }

  tratar(m) {
    switch (m?.tipo) {
      case MSG.ESTADO_COMPLETO:
        this.estado = ancorarRelogio(m.estado);
        this.emitir("estado", null);
        this._pronto?.(); this._pronto = null;
        break;

      case MSG.ESTADO_DELTA:
        if (!this.estado) return;                 // ainda esperando o estado completo
        if (m.versao <= this.estado.versao) return; // versão velha: ignora
        if (m.base !== this.estado.versao) {        // pulei alguma: peço tudo de novo
          this.enviar({ tipo: MSG.PEDIR_ESTADO });
          return;
        }
        Object.assign(this.estado, m.campos);
        this.estado.versao = m.versao;
        ancorarRelogio(this.estado, m.campos);
        this.emitir("estado", m.campos);
        break;

      case MSG.JOGADA_REJEITADA: this.emitir("rejeitada", m.motivo); break;
      case MSG.PONG:
        this.latencia = Date.now() - m.t;
        this.emitir("latencia", this.latencia);
        break;
      case MSG.AVISO: this.emitir("aviso", m.texto, m.nivel, typeof m.grupo === "string" ? m.grupo : undefined); break;
      case MSG.CHAT: this.emitir("chat", m); break;
      case MSG.CHAMADA: this.emitir("chamada", m); break;
      case MSG.TT: this.emitir("tt", m); break;
      case MSG.TORCIDA: if (m.cor === "brancas" || m.cor === "pretas") this.emitir("torcida", m); break;
      case MSG.RECUSADO: this._recusado?.(m.motivo); this.emitir("aviso", m.motivo, "erro"); break;
      default: break;
    }
  }

  /* ---------- intenções (o host decide se valem) ---------- */
  jogar(jogada) { this.enviar({ tipo: MSG.JOGADA, jogada, versao: this.estado?.versao }); }
  sentar(cor) { this.enviar({ tipo: MSG.SENTAR, cor }); }
  levantar() { this.enviar({ tipo: MSG.LEVANTAR }); }
  desistir() { this.enviar({ tipo: MSG.DESISTIR }); }
  proporEmpate() { this.enviar({ tipo: MSG.PROPOR_EMPATE }); }
  responderEmpate(aceito) { this.enviar({ tipo: MSG.RESPONDER_EMPATE, aceito }); }
  pedirRevanche() { this.enviar({ tipo: MSG.REVANCHE }); }
  chat(texto) { this.enviar({ tipo: MSG.CHAT, texto }); }
  entrarFila() { this.enviar({ tipo: MSG.ENTRAR_FILA }); }
  sairFila() { this.enviar({ tipo: MSG.SAIR_FILA }); }
  /** Xadrez RPG: decidir o confronto ou agir na batalha. */
  responder(resposta) { this.enviar({ tipo: MSG.RESPONDER, resposta }); }
  /** Chess TPS: o que a minha peça fez no tiroteio ao vivo (ver dueloSala.js). */
  tiroteio(msg) { this.enviar({ ...msg, tipo: MSG.TT }); }
  /** Quem não está jogando torce por um lado ("brancas" | "pretas"). */
  torcer(cor) { this.enviar({ tipo: MSG.TORCIDA, cor }); }
  enviarSaldo(moedas) { this.enviar({ tipo: MSG.SALDO, moedas }); }
  responderChamada(aceito) { this.enviar({ tipo: MSG.ACEITAR_ASSENTO, aceito: Boolean(aceito) }); }

  sair() {
    clearInterval(this.pinger);
    this._ouvintes = {};
    this.t.fechar();
  }
}
