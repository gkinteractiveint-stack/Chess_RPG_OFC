/**
 * lobby.js — Operações do lobby no banco.
 *
 * Nós usados:
 *   rooms/{codigo}  → resumo da sala (TODAS, públicas e privadas) + relay/ (plano B)
 *   lobby/{codigo}  → cópia do resumo SÓ das salas públicas
 *
 * Por que dois nós? As regras de segurança deixam LISTAR "lobby" mas não "rooms"
 * (em rooms só dá para ler uma sala sabendo o código). É isso que torna a sala
 * privada realmente invisível, e não apenas "escondida pela interface".
 *
 * Resumo: { nome, hostName, hostPeerId, variante, tempo, privada, status:
 *           "aguardando"|"jogando", jogadores, fila, vagasFila, espectadores,
 *           permiteEspectadores, criadaEm, ultimoSinal }
 */
import { CONFIG } from "../config.js";

// Sem 0/O, 1/I/L: fácil de ditar por telefone.
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function gerarCodigo() {
  const v = new Uint32Array(6);
  crypto.getRandomValues(v);
  return [...v].map((n) => ALFABETO[n % ALFABETO.length]).join("");
}

export function normalizarCodigo(texto) {
  return String(texto || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

/** Cria a sala com um código inédito (transação: só grava se o código estiver livre). */
export async function reservarSala(banco, resumo) {
  for (let i = 0; i < 6; i++) {
    const codigo = gerarCodigo();
    const r = await banco.transacao(`rooms/${codigo}`, (atual) => (atual === null ? resumo : undefined));
    if (r.confirmada) return codigo;
  }
  throw new Error("Não consegui gerar um código de sala livre");
}

export const salaAtiva = (s, agora) => Boolean(s?.ultimoSinal) && agora - s.ultimoSinal < CONFIG.SALA_INATIVA_MS;

/** Lista de salas públicas em tempo real (já sem salas mortas), mais novas primeiro. */
export function ouvirSalasPublicas(banco, cb) {
  let ultimo = {};
  const emitir = () => {
    const agora = banco.agora();
    const lista = Object.entries(ultimo || {})
      .filter(([, s]) => s && !s.privada && salaAtiva(s, agora))
      .map(([codigo, s]) => ({ codigo, ...s }))
      .sort((a, b) => (b.criadaEm || 0) - (a.criadaEm || 0));
    cb(lista);
  };
  const parar = banco.ouvir("lobby", (v) => { ultimo = v || {}; emitir(); });
  const relogio = setInterval(emitir, 5000); // some da lista quem parou de dar sinal
  return () => { parar(); clearInterval(relogio); };
}

export async function obterSala(banco, codigo) {
  const s = await banco.ler(`rooms/${codigo}`);
  if (!s || !s.nome) return null;
  return { codigo, ...s, relay: undefined, ativa: salaAtiva(s, banco.agora()) };
}

/** Grava o resumo em rooms/ (sem apagar o relay) e espelha/remove em lobby/. */
export async function publicarResumo(banco, codigo, resumo) {
  await banco.atualizar(`rooms/${codigo}`, resumo);
  if (resumo.privada) await banco.remover(`lobby/${codigo}`);
  else await banco.gravar(`lobby/${codigo}`, resumo);
}

export async function removerSala(banco, codigo) {
  await Promise.all([banco.remover(`rooms/${codigo}`), banco.remover(`lobby/${codigo}`)]);
}
