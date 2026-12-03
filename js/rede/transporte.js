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
    // Mensagens que chegaram antes de existir algum ouvinte. Importante no relay:
    // o Firebase entrega na hora (de forma síncrona) o que já está no cache
    // quando começamos a ouvir — ou seja, DENTRO do construtor, antes de quem
    // criou o transporte ter tido a chance de chamar on("mensagem"). Sem esta
    // fila, o "hello" do cliente se perdia e o plano B nunca conectava.
    this._pendentes = [];
  }

  on(evento, fn) {
    this._ouvintes[evento]?.push(fn);
    if (evento === "mensagem" && this._pendentes.length) {
      const fila = this._pendentes;
      this._pendentes = [];
      queueMicrotask(() => { for (const args of fila) this.emitir("mensagem", ...args); });
    }
    return this;
  }

  emitir(evento, ...args) {
    if (evento === "mensagem" && !this._ouvintes.mensagem.length) {
      this._pendentes.push(args);
      return;
    }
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
