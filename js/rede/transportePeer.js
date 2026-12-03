/**
 * transportePeer.js — Transporte P2P via WebRTC usando PeerJS.
 *
 * O PeerJS cuida da sinalização (servidor público gratuito 0.peerjs.com) e do
 * WebRTC; depois de conectados, os dados vão DIRETO entre os navegadores.
 * A biblioteca (vendor/peerjs.min.js) só é carregada quando o modo online abre.
 */
import { Transporte } from "./transporte.js";
import { CONFIG } from "../config.js";

let carregando = null;

/** Injeta vendor/peerjs.min.js e devolve a classe Peer. */
export function carregarPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!carregando) {
    carregando = new Promise((resolver, rejeitar) => {
      const s = document.createElement("script");
      s.src = new URL("../../vendor/peerjs.min.js", import.meta.url).href;
      s.onload = () => (window.Peer ? resolver(window.Peer) : rejeitar(new Error("PeerJS não carregou")));
      s.onerror = () => { carregando = null; rejeitar(new Error("Falha ao baixar PeerJS")); };
      document.head.appendChild(s);
    });
  }
  return carregando;
}

/**
 * Cria um Peer e espera ele se registrar no servidor de sinalização.
 * @param {string} [id]  id desejado (o host usa um id previsível por sala)
 */
export async function criarPeer(id, timeoutMs = CONFIG.TIMEOUT_P2P_MS) {
  const Peer = await carregarPeerJS();
  return new Promise((resolver, rejeitar) => {
    const peer = id ? new Peer(id, { ...CONFIG.PEERJS_OPCOES }) : new Peer({ ...CONFIG.PEERJS_OPCOES });
    const t = setTimeout(() => { peer.destroy(); rejeitar(new Error("Servidor PeerJS não respondeu")); }, timeoutMs);
    peer.on("open", () => { clearTimeout(t); resolver(peer); });
    peer.on("error", (e) => { clearTimeout(t); peer.destroy(); rejeitar(e); });
  });
}

/** Embrulha uma DataConnection do PeerJS na interface Transporte. */
export class TransportePeer extends Transporte {
  constructor(conn, peerProprio = null) {
    super("p2p");
    this.conn = conn;
    this.peerProprio = peerProprio; // o cliente destrói o próprio Peer ao fechar
    conn.on("data", (d) => {
      try { this.emitir("mensagem", typeof d === "string" ? JSON.parse(d) : d); }
      catch (e) { console.warn("mensagem P2P inválida", e); }
    });
    conn.on("close", () => this.marcarFechado());
    conn.on("error", () => this.marcarFechado());
    // Se o WebRTC cair (ICE "failed"/"disconnected" por muito tempo), avisa.
    conn.peerConnection?.addEventListener?.("iceconnectionstatechange", () => {
      const st = conn.peerConnection.iceConnectionState;
      if (st === "failed" || st === "closed") this.marcarFechado();
    });
  }

  enviar(msg) {
    if (this.aberto && this.conn.open) this.conn.send(msg);
  }

  fechar() {
    try { this.conn.close(); } catch { /* já fechado */ }
    if (this.peerProprio) { try { this.peerProprio.destroy(); } catch { /* ok */ } }
    this.marcarFechado();
  }
}

/**
 * Cliente: tenta abrir um canal P2P com o host.
 * Rejeita se não conseguir em timeoutMs (aí entra o plano B).
 */
export async function conectarP2P(hostPeerId, metadados, timeoutMs = CONFIG.TIMEOUT_P2P_MS) {
  const inicio = Date.now();
  const peer = await criarPeer(undefined, timeoutMs);
  const resta = Math.max(1000, timeoutMs - (Date.now() - inicio));
  return new Promise((resolver, rejeitar) => {
    const conn = peer.connect(hostPeerId, { reliable: true, serialization: "json", metadata: metadados });
    const falhar = (motivo) => { clearTimeout(t); try { peer.destroy(); } catch { /* ok */ } rejeitar(new Error(motivo)); };
    const t = setTimeout(() => falhar("P2P não abriu a tempo"), resta);
    conn.on("open", () => { clearTimeout(t); resolver(new TransportePeer(conn, peer)); });
    conn.on("error", (e) => falhar(String(e?.type || e)));
    peer.on("error", (e) => falhar(String(e?.type || e)));
  });
}
