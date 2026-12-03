/**
 * transporte.js — Interface comum de transporte + implementação "loopback".
 *
 * Qualquer canal (PeerJS, relay do Firebase, loopback) oferece:
 *   tipo                      "p2p" | "relay" | "local"
 *   enviar(msg)               objeto JSON
 *   on("mensagem", fn(msg))   mensagem recebida (já como objeto)
 *   on("fechar", fn())        canal caiu ou foi fechado
 *   fechar()
 *
 * Por isso a lógica da sala (host e cliente) é escrita UMA vez e funciona
 * igual por qualquer caminho — inclusive o plano B, que é transparente.
 */
export class Transporte {
  constructor(tipo) {
    this.tipo = tipo;
    this.aberto = true;
    this._ouvintes = { mensagem: [], fechar: [] };
  }

  on(evento, fn) {
    this._ouvintes[evento]?.push(fn);
    return this;
  }

  emitir(evento, ...args) {
    for (const fn of this._ouvintes[evento] || []) {
      try { fn(...args); } catch (e) { console.error(`[transporte ${this.tipo}] erro no ouvinte de ${evento}`, e); }
    }
  }

  /** Chamado pelas subclasses quando o canal morre (uma única vez). */
  marcarFechado() {
    if (!this.aberto) return;
    this.aberto = false;
    this.emitir("fechar");
  }

  enviar() { throw new Error("enviar() não implementado"); }
  fechar() { this.marcarFechado(); }
}

/**
 * Par de transportes ligados em memória. O host usa para conversar com o seu
 * PRÓPRIO cliente: assim a tela do host é exatamente a mesma de qualquer
 * participante. As mensagens passam por JSON (como na rede de verdade) e são
 * entregues de forma assíncrona.
 */
export function criarParLocal() {
  const a = new Transporte("local");
  const b = new Transporte("local");
  const ligar = (de, para) => {
    de.enviar = (msg) => {
      if (!de.aberto) return;
      const copia = JSON.parse(JSON.stringify(msg));
      queueMicrotask(() => { if (para.aberto) para.emitir("mensagem", copia); });
    };
    de.fechar = () => { de.marcarFechado(); para.marcarFechado(); };
  };
  ligar(a, b);
  ligar(b, a);
  return [a, b];
}
