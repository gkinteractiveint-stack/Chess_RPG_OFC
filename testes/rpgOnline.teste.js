/** Xadrez RPG online: confronto e batalha passando pelo host (rode: node testes/rpgOnline.teste.js). */
import assert from "node:assert/strict";
import { CONFIG } from "../js/config.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";
import { obterRegras } from "../js/regras/index.js";

CONFIG.RPG_TEMPO_DECISAO = 0.2;
CONFIG.RPG_TEMPO_ACAO = 0.2;
const R = obterRegras("rpg");
const banco = {
  agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
  aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
};
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
globalThis.location = { search: "" };

const host = new HostSala({ banco, salaId: "RPG001", meuId: "h", meuNome: "Host",
  config: { nome: "RPG", variante: "rpg", tempo: "5+0", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
await ch.iniciar();
const [a, b] = criarParLocal();
host.novaConexao(a, { id: "a" });
const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
await ca.iniciar(); await espera();
ch.sentar("brancas"); await espera();
ca.sentar(); await espera();

const est = (c) => R.desserializar(c.estado.partida.tabuleiro);
for (const [c, de, para] of [[ch, "e2", "e4"], [ca, "d7", "d5"], [ch, "e4", "d5"]]) { c.jogar({ de, para }); await espera(); }
let p = R.pendencia(est(ca));
assert.equal(p?.tipo, "confronto", "a réplica recebe a pendência");
assert.equal(p.cor, "pretas");

// Prazo: as pretas não respondem → o host decide sozinho (deixa capturar).
await espera(CONFIG.RPG_TEMPO_DECISAO * 1000 + 1200);
assert.equal(R.pendencia(est(ch)), null, "tempo esgotado → deixou capturar");
assert.equal(R.pecas(est(ch)).d5.cor, "brancas");
assert.equal(est(ch).contra.pretas, 1, "não gastou o contra-ataque");

// Dama preta recaptura; agora as BRANCAS decidem e confrontam.
ca.jogar({ de: "d8", para: "d5" }); await espera();
p = R.pendencia(est(ch));
assert.equal(p?.cor, "brancas");
ca.responder({ confrontar: true }); await espera();
assert.equal(R.pendencia(est(ca)).tipo, "confronto", "só o dono da peça atacada decide");
ch.responder({ confrontar: true }); await espera();
assert.equal(R.pendencia(est(ch)).tipo, "batalha", "batalha começou para todos");
assert.equal(ch.estado.partida.relogio.rodando, false, "relógio parado na batalha");

// Cada lado responde só na sua vez, até a luta acabar.
for (let i = 0; i < 100 && R.pendencia(est(ch)); i++) {
  const pp = R.pendencia(est(ch));
  const outro = pp.cor === "brancas" ? ca : ch;
  outro.responder({ tipo: "atacar" }); // fora da vez: ignorado
  const c = pp.cor === "brancas" ? ch : ca;
  c.responder(R.respostaBot(est(ch), pp.cor)); await espera();
}
const e1 = est(ca);
assert.equal(R.pendencia(e1), null);
assert.ok(R.batalha(e1).fim, "a última batalha fica no estado (para a tela mostrar o final)");
assert.equal(ca.estado.partida.lances.length, 4);
assert.match(ca.estado.partida.lances[3].san, /⚔/);
assert.equal(ch.estado.partida.relogio.rodando, true, "relógio volta");
assert.deepEqual(ch.estado.partida, ca.estado.partida, "todas as réplicas iguais");
await host.encerrar();
console.log("✔ testes do Xadrez RPG online passaram");
process.exit(0);
