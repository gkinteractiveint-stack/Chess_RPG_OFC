/**
 * banco.js — Camada de "banco de dados em tempo real" usada pelo lobby, pelo
 * relay (plano B) e, na Etapa 4, pela transação de migração de host.
 *
 * Duas implementações com a MESMA interface:
 *   • BancoFirebase — Firebase Realtime Database (produção, entre computadores).
 *   • BancoLocal    — localStorage + Web Locks, entre ABAS do mesmo navegador.
 *                     Usado automaticamente enquanto o config.js tiver placeholders,
 *                     para você testar tudo sem criar conta em lugar nenhum.
 *
 * Interface (caminhos são strings tipo "rooms/ABC123/nome"):
 *   tipo                         "firebase" | "local"
 *   iniciar()                    → Promise   (login anônimo, offset do relógio...)
 *   agora()                      → ms no relógio do servidor (corrige relógios errados)
 *   ler(c)                       → Promise<valor | null>
 *   gravar(c, v) / atualizar(c, {campo: v}) / remover(c)   → Promise
 *   empurrar(c, v)               → Promise<chave>   (chaves crescem no tempo: fila ordenada)
 *   ouvir(c, cb(valor))          → função para parar de ouvir
 *   ouvirFilhos(c, cb(chave, valor))  → idem; chamado uma vez por filho NOVO
 *   aoDesconectar(c, {acao: "remover"|"gravar"|"atualizar", valor})  → Promise
 *   cancelarAoDesconectar(c)     → Promise
 *   transacao(c, fn(atual) → novo | undefined)  → Promise<{confirmada, valor}>
 *        (undefined aborta; fn pode ser chamada mais de uma vez)
 */
import { CONFIG, FIREBASE_CONFIG } from "../config.js";

let instancia = null;

/** O config.js ainda está com os placeholders? */
export function firebaseConfigurado() {
  const c = FIREBASE_CONFIG || {};
  return Boolean(c.apiKey && c.databaseURL) &&
    !String(c.apiKey).includes("COLE_AQUI") && !String(c.databaseURL).includes("SEU-PROJETO");
}

export function modoRede() {
  if (CONFIG.MODO_REDE === "firebase" || CONFIG.MODO_REDE === "local") return CONFIG.MODO_REDE;
  return firebaseConfigurado() ? "firebase" : "local";
}

/** Banco único da aplicação (criado e iniciado na primeira chamada). */
export async function obterBanco() {
  if (!instancia) {
    instancia = (async () => {
      const banco = modoRede() === "firebase"
        ? new (await import("./bancoFirebase.js")).BancoFirebase()
        : new (await import("./bancoLocal.js")).BancoLocal();
      await banco.iniciar();
      return banco;
    })();
    instancia.catch(() => { instancia = null; }); // permite tentar de novo
  }
  return instancia;
}
