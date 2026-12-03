/**
 * classicoBot.worker.js — Roda o motor de busca numa thread separada.
 * Assim, enquanto o bot "pensa" (até alguns segundos), as animações e o
 * relógio continuam lisos na tela.
 *
 * Mensagem recebida: { id, estado: string serializado, nivel }
 * Resposta:          { id, resultado: {jogada, info} | null } ou { id, erro }
 */
import { escolherJogada } from "./classicoBusca.js";

self.onmessage = (e) => {
  const { id, estado, nivel } = e.data;
  try {
    self.postMessage({ id, resultado: escolherJogada(estado, nivel) });
  } catch (err) {
    self.postMessage({ id, erro: String(err?.message || err) });
  }
};
