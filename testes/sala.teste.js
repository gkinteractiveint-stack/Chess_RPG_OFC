/** Testes do host autoritativo + clientes (rode: node testes/sala.teste.js). */
import assert from "node:assert/strict";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

// Banco falso: só guarda o que o host publica.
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
globalThis.location = { search: "" };

const host = new HostSala({ banco, salaId: "TESTE1", meuId: "h", meuNome: "Host",
  config: { nome: "Sala teste", variante: "classico", tempo: "5+0", privada: false, vagasFila: 5, permiteEspectadores: true, rotacao: "vencedorFica" } });
const tHost = await host.iniciar();
const ch = new ClienteSala({ transporte: tHost, meuId: "h", meuNome: "Host" });
await ch.iniciar();
ch.sentar("brancas"); await espera();
assert.equal(ch.minhaCor, "brancas");
assert.equal(dados["lobby/TESTE1"].jogadores, 1);

// Convidado conecta (como se fosse P2P/relay)
function conectar(id, nome) {
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id });
  return new ClienteSala({ transporte: b, meuId: id, meuNome: nome });
}
const cg = conectar("g", "Convidado"); await cg.iniciar(); await espera();
assert.ok(cg.estado.espectadores.includes("g"));
cg.sentar(); await espera();
assert.equal(cg.minhaCor, "pretas");
assert.ok(cg.estado.partida, "partida começou com os dois sentados");
assert.equal(dados["lobby/TESTE1"].status, "jogando");

// Espectador
const ce = conectar("e", "Espia"); await ce.iniciar(); await espera();
assert.equal(ce.estado.espectadores.length, 1);

// Jogada fora da vez é rejeitada pelo host
let rejeitada = null; cg.on("rejeitada", (m) => { rejeitada = m; });
cg.jogar({ de: "e7", para: "e5" }); await espera();
assert.equal(rejeitada, "Não é a sua vez");
// Espectador não joga
let rejE = null; ce.on("rejeitada", (m) => { rejE = m; });
ce.jogar({ de: "e2", para: "e4" }); await espera();
assert.ok(rejE);
// Lances válidos chegam a todos, com a mesma versão
ch.jogar({ de: "e2", para: "e4" }); await espera();
cg.jogar({ de: "e7", para: "e5" }); await espera();
for (const c of [ch, cg, ce]) assert.equal(c.estado.partida.lances.length, 2);
assert.equal(ch.estado.versao, ce.estado.versao);
assert.equal(ch.estado.partida.relogio.rodando, true);

// Pular versão → pede estado completo
ce.estado.versao -= 1;
ch.jogar({ de: "d1", para: "h5" }); await espera(40);
assert.equal(ce.estado.partida.lances.length, 3, "reconstruiu pelo estadoCompleto");

// Empate: proposta e recusa; depois desistência
cg.proporEmpate(); await espera();
assert.equal(ch.estado.propostaEmpate, "pretas");
ch.responderEmpate(false); await espera();
assert.equal(ch.estado.propostaEmpate, null);
cg.desistir(); await espera();
assert.deepEqual(ce.estado.partida.resultado, { tipo: "desistencia", vencedor: "brancas" });

// Revanche: precisa dos dois; cores invertem
ch.pedirRevanche(); await espera();
assert.ok(ch.estado.partida.resultado);
cg.pedirRevanche(); await espera();
assert.equal(cg.minhaCor, "brancas"); assert.equal(ch.minhaCor, "pretas");
assert.equal(cg.estado.partida.resultado, null);

// Jogador sai no meio → abandono, assento livre
cg.sair(); await espera();
assert.equal(ch.estado.partida.resultado.tipo, "abandono");
assert.equal(ch.estado.mesa.brancas, null);
assert.ok(!ch.estado.participantes.g);
// Espectador senta no lugar e nova partida começa
ce.sentar(); await espera();
assert.equal(ce.minhaCor, "brancas");
assert.equal(ce.estado.partida.resultado, null);
assert.deepEqual(ce.estado.ordemSucessao, ["e"]);

await host.encerrar();
assert.ok(!dados["lobby/TESTE1"]);
console.log("✔ testes de sala (host autoritativo) passaram");
process.exit(0);
