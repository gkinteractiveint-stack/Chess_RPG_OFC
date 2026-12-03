/** Testes da fila, chamada e giro da mesa (rode: node testes/fila.teste.js). */
import assert from "node:assert/strict";
import { CONFIG } from "../js/config.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

// Tempos curtos para o teste não demorar.
CONFIG.ATRASO_ROTACAO_MS = 40;
CONFIG.TEMPO_ACEITAR_ASSENTO = 0.25; // segundos

const dados = {};
const banco = {
  agora: () => Date.now(),
  atualizar: async (c, v) => { dados[c] = { ...(dados[c] || {}), ...v }; },
  gravar: async (c, v) => { dados[c] = v; },
  remover: async (c) => { delete dados[c]; },
  aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {},
  ouvirFilhos: () => () => {},
};
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const aposGiro = () => espera(CONFIG.ATRASO_ROTACAO_MS + 40);
globalThis.location = { search: "" };

async function criarSala(salaId, extra = {}) {
  const host = new HostSala({ banco, salaId, meuId: "h", meuNome: "Host",
    config: { nome: "Sala", variante: "classico", tempo: "5+0", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica", ...extra } });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  const conectar = async (id, nome) => {
    const [a, b] = criarParLocal();
    host.novaConexao(a, { id });
    const c = new ClienteSala({ transporte: b, meuId: id, meuNome: nome });
    await c.iniciar();
    await espera();
    return c;
  };
  return { host, ch, conectar };
}

/* ===================================================== vencedor fica */
{
  const { host, ch, conectar } = await criarSala("FILA01");
  ch.sentar("brancas"); await espera();
  const ca = await conectar("a", "Ana");
  ca.sentar(); await espera();
  assert.ok(ch.estado.partida && !ch.estado.partida.resultado, "partida h × a começou");

  const cb = await conectar("b", "Beto");
  const cc = await conectar("c", "Caio");
  cb.entrarFila(); await espera();
  cc.entrarFila(); await espera();
  assert.deepEqual(ch.estado.fila, ["b", "c"]);
  assert.ok(!ch.estado.espectadores.includes("b"), "fila e espectadores são papéis exclusivos");
  assert.equal(cb.minhaPosicaoFila, 1);
  assert.equal(cc.minhaPosicaoFila, 2);
  assert.equal(dados["lobby/FILA01"].fila, 2);

  // Com fila, não há revanche: a mesa gira.
  let chamadaB = null; cb.on("chamada", (m) => { chamadaB = m; });
  ca.desistir(); await espera();
  assert.equal(ch.estado.partida.resultado.vencedor, "brancas");
  let aviso = null; ch.on("aviso", (t) => { aviso = t; });
  ch.pedirRevanche(); await espera();
  assert.match(aviso, /fila/);

  await aposGiro();
  // Ana perdeu → fim da fila; Host (vencedor) fica e troca de cor; Beto é chamado.
  assert.deepEqual(ch.estado.fila, ["b", "c", "a"]);
  assert.equal(ch.estado.mesa.pretas, "h", "quem fica troca de cor");
  assert.equal(ch.estado.mesa.brancas, null);
  assert.equal(ch.estado.chamada.id, "b");
  assert.equal(ch.estado.chamada.cor, "brancas");
  assert.ok(chamadaB, "Beto recebeu a mensagem de chamada");
  assert.ok(cb.fuiChamado);
  assert.ok(ch.estado.chamada.restanteMs > 0);

  // Caio tenta furar sentando direto: recusado.
  cc.sentar("brancas"); await espera();
  assert.equal(ch.estado.mesa.brancas, null);

  cb.responderChamada(true); await espera();
  assert.equal(cb.minhaCor, "brancas");
  assert.equal(ch.estado.chamada, null);
  assert.deepEqual(ch.estado.fila, ["c", "a"]);
  assert.ok(ch.estado.partida && !ch.estado.partida.resultado && ch.estado.partida.lances.length === 0, "nova partida b × h");

  // Empate no "vencedor fica": sai quem está sentado há mais tempo (o Host).
  cb.proporEmpate(); await espera();
  ch.responderEmpate(true); await espera();
  assert.equal(ch.estado.partida.resultado.tipo, "acordo");
  await aposGiro();
  assert.deepEqual(ch.estado.fila, ["c", "a", "h"]);
  assert.equal(ch.estado.mesa.pretas, "b", "Beto ficou e trocou de cor");
  assert.equal(ch.estado.chamada.id, "c");

  // Caio recusa → vira espectador e a Ana é chamada.
  cc.responderChamada(false); await espera();
  assert.ok(ch.estado.espectadores.includes("c"));
  assert.deepEqual(ch.estado.fila, ["a", "h"]);
  assert.equal(ch.estado.chamada.id, "a");

  // Ana deixa o tempo acabar → espectadora; o Host é chamado e aceita sentando.
  await espera(CONFIG.TEMPO_ACEITAR_ASSENTO * 1000 + 60);
  assert.ok(ch.estado.espectadores.includes("a"), "tempo da chamada esgotou");
  assert.equal(ch.estado.chamada.id, "h");
  ch.sentar(); await espera(); // sentar estando chamado = aceitar
  assert.equal(ch.minhaCor, "brancas");
  assert.ok(ch.estado.partida && !ch.estado.partida.resultado);

  // Fila cheia (3 vagas) e sair da fila.
  const cd = await conectar("d", "Dani");
  const ce = await conectar("e", "Edu");
  for (const c of [ca, cc, cd]) { c.entrarFila(); await espera(); }
  assert.deepEqual(ch.estado.fila, ["a", "c", "d"]);
  let avisoE = null; ce.on("aviso", (t, n) => { if (n === "erro") avisoE = t; });
  ce.entrarFila(); await espera();
  assert.match(avisoE, /cheia/);
  assert.ok(ch.estado.espectadores.includes("e"));
  cc.sairFila(); await espera();
  assert.deepEqual(ch.estado.fila, ["a", "d"]);
  assert.ok(ch.estado.espectadores.includes("c"));

  // Quem está na fila e cai sai da fila.
  cd.sair(); await espera();
  assert.deepEqual(ch.estado.fila, ["a"]);

  // Ordem de sucessão (migração de host, Etapa 4): mesa → fila → espectadores.
  assert.deepEqual(ch.estado.ordemSucessao, ["b", "a", "e", "c"]);
  await host.encerrar();
}

/* ===================================================== dois saem */
{
  const { host, ch, conectar } = await criarSala("FILA02", { rotacao: "doisSaem", vagasFila: 5 });
  ch.sentar("brancas"); await espera();
  const ca = await conectar("a", "Ana"); ca.sentar(); await espera();
  const cb = await conectar("b", "Beto");
  const cc = await conectar("c", "Caio");
  cb.entrarFila(); await espera();
  cc.entrarFila(); await espera();
  ca.desistir(); await espera();
  await aposGiro();
  // Saem os dois (vencedor entra primeiro na fila); Beto é chamado para as brancas.
  assert.deepEqual(ch.estado.fila, ["b", "c", "h", "a"]);
  assert.equal(ch.estado.chamada.id, "b");
  cb.responderChamada(true); await espera();
  assert.equal(ch.estado.chamada.id, "c", "segundo assento: chama o próximo");
  cc.responderChamada(true); await espera();
  assert.equal(cb.minhaCor, "brancas");
  assert.equal(cc.minhaCor, "pretas");
  assert.deepEqual(ch.estado.fila, ["h", "a"]);
  assert.ok(ch.estado.partida && !ch.estado.partida.resultado);
  await host.encerrar();
}

/* ============ alguém entra na fila depois que a partida acabou (fila vazia) */
{
  const { host, ch, conectar } = await criarSala("FILA03");
  ch.sentar("brancas"); await espera();
  const ca = await conectar("a", "Ana"); ca.sentar(); await espera();
  ca.desistir(); await espera();
  await aposGiro();
  assert.equal(ch.estado.mesa.brancas, "h", "fila vazia: ninguém sai");
  const cb = await conectar("b", "Beto");
  cb.entrarFila(); await espera();
  await aposGiro();
  assert.equal(ch.estado.chamada?.id, "b", "a mesa girou quando chegou alguém na fila");
  assert.deepEqual(ch.estado.fila, ["b", "a"]);
  await host.encerrar();
}

/* ============ fila vazia + assento livre: "entrar na fila" senta direto */
{
  const { host, ch, conectar } = await criarSala("FILA04");
  ch.sentar("brancas"); await espera();
  const ca = await conectar("a", "Ana");
  ca.entrarFila(); await espera();
  assert.equal(ca.minhaCor, "pretas");
  assert.deepEqual(ch.estado.fila, []);
  await host.encerrar();
}

console.log("✔ testes da fila (chamada, rotação vencedorFica/doisSaem) passaram");
process.exit(0);
