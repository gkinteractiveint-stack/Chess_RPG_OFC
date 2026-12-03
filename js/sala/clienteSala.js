/**
 * clienteSala.js — O lado de CADA participante (inclusive o host, via loopback).
 *
 *  • guarda a réplica completa do estado da sala (útil para a migração de host);
 *  • aplica estadoDelta só se a "base" bater com a versão local — se pulou uma
 *    versão, pede o estado completo ao host;
 *  • transforma cliques em INTENÇÕES (jogar, sentar, desistir...) e envia ao host;
 *  • mede a latência com ping/pong.
 *
 * Eventos: "estado"(campos|null), "rejeitada"(motivo), "aviso"(texto, nivel),
 *          "chat"(msg), "latencia"(ms), "desconectado"()
 */
import { CONFIG } from "../config.js";
import { MSG } from "../rede/protocolo.js";
import { ancorarRelogio, corDe } from "./estadoSala.js";

export class ClienteSala {
  constructor({ transporte, meuId, meuNome }) {
    this.t = transporte;
    this.meuId = meuId;
    this.meuNome = meuNome;
    this.estado = null;
    this.latencia = null;
    this._ouvintes = {};
  }

  on(evento, fn) { (this._ouvintes[evento] ||= []).push(fn); return this; }
  emitir(evento, ...a) { for (const fn of this._ouvintes[evento] || []) { try { fn(...a); } catch (e) { console.error(e); } } }

  get tipoConexao() { return this.t.tipo; }
  get minhaCor() { return corDe(this.estado, this.meuId); }
  get souHost() { return this.estado?.hostId === this.meuId; }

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
      this.enviar({ tipo: MSG.HELLO, id: this.meuId, nome: this.meuNome });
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
        if ("partida" in m.campos) ancorarRelogio(this.estado);
        this.emitir("estado", m.campos);
        break;

      case MSG.JOGADA_REJEITADA: this.emitir("rejeitada", m.motivo); break;
      case MSG.PONG:
        this.latencia = Date.now() - m.t;
        this.emitir("latencia", this.latencia);
        break;
      case MSG.AVISO: this.emitir("aviso", m.texto, m.nivel); break;
      case MSG.CHAT: this.emitir("chat", m); break;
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

  sair() {
    clearInterval(this.pinger);
    this._ouvintes = {};
    this.t.fechar();
  }
}
