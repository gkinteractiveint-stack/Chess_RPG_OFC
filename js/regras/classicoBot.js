/**
 * classicoBot.js — Ponte entre o jogo e o motor de busca do Clássico.
 * Tenta usar um Web Worker (módulo); se o navegador não suportar, roda o motor
 * na thread principal mesmo (a tela pode engasgar um pouco enquanto ele pensa).
 */
let worker = null;
let workerFalhou = false;
let proximoId = 1;
const pendentes = new Map();

function obterWorker() {
  if (worker || workerFalhou) return worker;
  try {
    worker = new Worker(new URL("./classicoBot.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const p = pendentes.get(e.data.id);
      if (!p) return;
      pendentes.delete(e.data.id);
      if (e.data.erro) p.rejeitar(new Error(e.data.erro)); else p.resolver(e.data.resultado);
    };
    worker.onerror = (e) => {
      // Worker de módulo indisponível: passa a usar a thread principal.
      e.preventDefault?.();
      workerFalhou = true;
      worker = null;
      for (const [id, p] of pendentes) { pendentes.delete(id); calcularLocal(p.estado, p.nivel).then(p.resolver, p.rejeitar); }
    };
  } catch {
    workerFalhou = true;
    worker = null;
  }
  return worker;
}

async function calcularLocal(estado, nivel) {
  const { escolherJogada } = await import("./classicoBusca.js");
  await new Promise((r) => setTimeout(r, 30)); // deixa a tela atualizar antes de pensar
  return escolherJogada(estado, nivel);
}

/** @returns {Promise<{jogada, info}|null>} */
export function pedirJogada(estadoSerializado, nivel) {
  const w = obterWorker();
  if (!w) return calcularLocal(estadoSerializado, nivel);
  return new Promise((resolver, rejeitar) => {
    const id = proximoId++;
    pendentes.set(id, { resolver, rejeitar, estado: estadoSerializado, nivel });
    w.postMessage({ id, estado: estadoSerializado, nivel });
  });
}
