/**
 * transporteRelay.js — PLANO B: troca de mensagens pelo banco (Firebase) quando
 * o WebRTC não conecta (firewall, NAT simétrico, rede corporativa...).
 *
 * Estrutura no banco:
 *   rooms/{sala}/relay/{clienteId}/paraHost/{chave}    → { t: "<json>" }
 *   rooms/{sala}/relay/{clienteId}/paraCliente/{chave} → { t: "<json>" }
 * Quem recebe lê cada mensagem (em ordem de chave = ordem de envio) e a APAGA,
 * então o nó não cresce. A mensagem vai como texto JSON porque o Firebase
 * descarta arrays vazios/objetos vazios e proíbe certos caracteres em chaves.
 */
import { Transporte } from "./transporte.js";

export class TransporteRelay extends Transporte {
  /**
   * @param {object} banco      interface de banco (banco.js)
   * @param {string} salaId
   * @param {string} clienteId
   * @param {"cliente"|"host"} lado
   */
  constructor(banco, salaId, clienteId, lado) {
    super("relay");
    this.banco = banco;
    this.base = `rooms/${salaId}/relay/${clienteId}`;
    this.lado = lado;
    const recebe = lado === "cliente" ? "paraCliente" : "paraHost";
    this.envia = lado === "cliente" ? "paraHost" : "paraCliente";
    this.processadas = new Set();
    this.parar = banco.ouvirFilhos(`${this.base}/${recebe}`, (chave, valor) => {
      if (!this.aberto || this.processadas.has(chave)) return;
      this.processadas.add(chave);
      banco.remover(`${this.base}/${recebe}/${chave}`).catch(() => {});
      try {
        const msg = JSON.parse(valor?.t);
        if (msg?.tipo === "__fechar") { this.encerrarLocal(); return; }
        this.emitir("mensagem", msg);
      } catch (e) { console.warn("mensagem de relay inválida", e); }
    });
    // Se o cliente sumir (aba fechada), o banco apaga o canal dele sozinho.
    if (lado === "cliente") banco.aoDesconectar(this.base, { acao: "remover" }).catch(() => {});
  }

  enviar(msg) {
    if (!this.aberto) return;
    this.banco.empurrar(`${this.base}/${this.envia}`, { t: JSON.stringify(msg) })
      .catch((e) => console.warn("relay: falha ao enviar", e));
  }

  encerrarLocal() {
    this.parar?.();
    this.marcarFechado();
  }

  fechar() {
    if (!this.aberto) return;
    // Avisa o outro lado antes de parar de ouvir.
    this.banco.empurrar(`${this.base}/${this.envia}`, { t: JSON.stringify({ tipo: "__fechar" }) }).catch(() => {});
    this.encerrarLocal();
    if (this.lado === "cliente") {
      setTimeout(() => this.banco.remover(this.base).catch(() => {}), 1500);
      this.banco.cancelarAoDesconectar(this.base).catch(() => {});
    }
  }
}
