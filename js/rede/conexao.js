/**
 * conexao.js — Estabelece os canais da topologia estrela.
 *
 *  Cliente: conectarAoHost() tenta P2P por até CONFIG.TIMEOUT_P2P_MS (~8 s);
 *           se falhar, devolve um TransporteRelay. Quem chama nem percebe a diferença.
 *  Host:    EscutaHost aceita conexões pelos DOIS caminhos ao mesmo tempo
 *           (PeerJS e relay) e entrega cada uma como um Transporte.
 */
import { CONFIG } from "../config.js";
import { criarPeer, conectarP2P, TransportePeer } from "./transportePeer.js";
import { TransporteRelay } from "./transporteRelay.js";

/** ?relay=1 na URL força o plano B (útil para testar). */
export function relayForcado() {
  try { return CONFIG.FORCAR_RELAY || new URLSearchParams(location.search).get("relay") === "1"; }
  catch { return CONFIG.FORCAR_RELAY; }
}

/**
 * @returns {Promise<Transporte>}
 */
export async function conectarAoHost({ banco, salaId, hostPeerId, meuId, aoTentarRelay, timeoutP2P = CONFIG.TIMEOUT_P2P_MS }) {
  if (hostPeerId && !relayForcado()) {
    try {
      return await conectarP2P(hostPeerId, { id: meuId }, timeoutP2P);
    } catch (e) {
      console.warn("[conexão] P2P falhou, usando plano B:", e.message);
    }
  }
  aoTentarRelay?.();
  return new TransporteRelay(banco, salaId, meuId, "cliente");
}

export class EscutaHost {
  /**
   * @param {object} o
   * @param {object} o.banco
   * @param {string} o.salaId
   * @param {(t: Transporte, meta: {id?: string}) => void} o.aoConectar
   * @param {boolean} [o.soRelay]   sem PeerJS (ex.: ninguém de fora vai conectar)
   * @param {number} [o.timeoutP2P]
   */
  constructor({ banco, salaId, aoConectar, soRelay = false, timeoutP2P = CONFIG.TIMEOUT_P2P_MS }) {
    this.soRelay = soRelay;
    this.timeoutP2P = timeoutP2P;
    this.banco = banco;
    this.salaId = salaId;
    this.aoConectar = aoConectar;
    this.peer = null;
    this.peerId = null;
    this.relays = new Map(); // clienteId → TransporteRelay ativo
  }

  /** Liga o PeerJS (se der) e o relay. Devolve o hostPeerId (ou null se só relay). */
  async iniciar() {
    if (!relayForcado() && !this.soRelay) {
      try {
        const id = `xnr-${this.salaId}-${Math.random().toString(36).slice(2, 8)}`.toLowerCase();
        this.peer = await criarPeer(id, this.timeoutP2P);
        this.peerId = this.peer.id;
        this.peer.on("connection", (conn) => {
          conn.on("open", () => this.aoConectar(new TransportePeer(conn), conn.metadata || {}));
        });
        // Perdeu o servidor de sinalização: conexões já abertas continuam; tenta voltar.
        this.peer.on("disconnected", () => { try { this.peer.reconnect(); } catch { /* ok */ } });
      } catch (e) {
        console.warn("[host] PeerJS indisponível, só relay:", e.message || e);
        this.peer = null;
        this.peerId = null;
      }
    }
    // Plano B: cada clienteId que aparecer em rooms/{sala}/relay vira um transporte.
    this.pararRelay = this.banco.ouvirFilhos(`rooms/${this.salaId}/relay`, (clienteId) => {
      const atual = this.relays.get(clienteId);
      if (atual?.aberto) return;
      const t = new TransporteRelay(this.banco, this.salaId, clienteId, "host");
      this.relays.set(clienteId, t);
      t.on("fechar", () => { if (this.relays.get(clienteId) === t) this.relays.delete(clienteId); });
      this.aoConectar(t, { id: clienteId });
    });
    return this.peerId;
  }

  encerrar() {
    this.pararRelay?.();
    for (const t of this.relays.values()) t.fechar();
    try { this.peer?.destroy(); } catch { /* ok */ }
  }
}
