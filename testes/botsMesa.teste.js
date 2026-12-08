/**
 * Mesas com bot, chat e torcida (rode: node testes/botsMesa.teste.js).
 *
 *  • 5 mesas, nomes diferentes que trocam a cada 2 h; níveis 1 muito fácil / 1 fácil / 2 médios / 1 difícil;
 *  • o bot senta, joga sozinho e pede revanche;
 *  • alguém entra na fila → quando a partida acaba o bot sai e o da fila senta;
 *  • assento vago sem fila → o bot volta para segurar quem ficou;
 *  • chat com anti-spam; torcida só de quem não joga, 1 vez a cada 30 s;
 *  • Chess TPS contra o bot: a tela do humano manda só o resultado.
 */
import assert from "node:assert/strict";
import { CONFIG } from "../js/config.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";
import { obterRegras } from "../js/regras/index.js";
import { mesasAgora, MESAS_BOT, TROCA_MS } from "../js/sala/botsMesa.js";
import { corDe } from "../js/sala/estadoSala.js";

globalThis.location = { search: "" };
CONFIG.ATRASO_ROTACAO_MS = 60;
const banco = {
  agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
  aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
};
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function ate(cond, msg, limite = 4000) {
  const fim = Date.now() + limite;
  while (!cond()) { if (Date.now() > fim) throw new Error(`demorou demais: ${msg}`); await espera(10); }
}

/* ---------------------------------------------------------------- mesas do dia */
const dia = Date.UTC(2026, 11, 8, 15);
const mesas = mesasAgora(dia);
assert.equal(mesas.length, 5, "5 mesas esperando");
assert.equal(new Set(mesas.map((m) => m.nome)).size, 5, "nomes diferentes");
assert.deepEqual(mesasAgora(dia + 1000).map((m) => m.nome), mesas.map((m) => m.nome), "mesmo momento = mesmos nomes");
// cada mesa troca a cada 2 h, em horários diferentes, e nunca repete o nome de antes
for (let i = 0; i < 5; i++) {
  const m = mesas[i];
  assert.ok(m.ate > dia && m.ate <= dia + TROCA_MS, "troca em até 2 h");
  assert.equal(mesasAgora(m.ate - 1)[i].nome, m.nome, "até a troca, mesmo nome");
  assert.notEqual(mesasAgora(m.ate)[i].nome, m.nome, "na troca, outro nome");
}
assert.equal(new Set(mesas.map((m) => m.ate)).size, 5, "cada mesa troca num horário");
const vistos = new Set();
for (let t = dia; t < dia + 7 * 86400e3; t += 20 * 60e3) {
  const nomesT = mesasAgora(t).map((m) => m.nome);
  assert.equal(new Set(nomesT).size, 5, "nunca dois nomes iguais ao mesmo tempo");
  nomesT.forEach((n) => vistos.add(n));
}
assert.ok(vistos.size >= 60, `muitos nomes diferentes numa semana (${vistos.size})`);
const niveis = MESAS_BOT.map((m) => m.nivel);
assert.equal(niveis.filter((n) => n === "muitoFacil").length, 1);
assert.equal(niveis.filter((n) => n === "facil").length, 1);
assert.equal(niveis.filter((n) => n === "medio").length, 2);
assert.equal(niveis.filter((n) => n === "dificil").length, 1);
for (const m of mesas) assert.match(m.nomeMesa, /^Mesa d[ao] /);
console.log("✔ 5 mesas agora:", mesas.map((m) => `${m.nome} (${m.nivel})`).join(", "));

/* ---------------------------------------------------------------- sala com bot */
const perfil = { ...mesas[1], variante: "classico", tempo: "livre", nivel: "muitoFacil" };
const host = new HostSala({ banco, salaId: "BOT001", meuId: "h", meuNome: "Gabriel", bot: perfil,
  config: { nome: perfil.nomeMesa, variante: "classico", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
host.bot.ritmo = 0.01;
const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Gabriel" });
await ch.iniciar();
ch.sentar(); await espera();
const e = host.estado;
let botId = host.bot.id;
assert.ok(corDe(e, botId), "bot sentado");
assert.ok(corDe(e, "h"), "humano sentado do outro lado");
assert.equal(host.resumo().bot, perfil.slot, "lobby sabe qual mesa virou sala");
assert.ok(host.partidaEmAndamento(), "partida começou sozinha");
assert.equal(ch.estado.participantes[botId].nome, perfil.nome);

// o humano joga lances legais; o bot responde sozinho
const R = obterRegras("classico");
const minhaCor = corDe(e, "h");
async function jogarHumano() {
  const est = R.desserializar(ch.estado.partida.tabuleiro);
  if (R.vezDe(est) !== minhaCor) return false;
  const pecas = R.pecas(est);
  for (const casa of Object.keys(pecas)) {
    if (pecas[casa].cor !== minhaCor) continue;
    const l = R.jogadasLegais(est, casa)[0];
    if (l) { ch.jogar({ de: l.de, para: l.para, ...(l.promocao ? { promocao: "q" } : {}) }); return true; }
  }
  return false;
}
for (let i = 0; i < 4; i++) {
  await ate(() => R.vezDe(R.desserializar(ch.estado.partida.tabuleiro)) === minhaCor, "vez do humano");
  await jogarHumano();
  await espera();
}
await ate(() => ch.estado.partida.lances.length >= 8, "bot jogou");
console.log("✔ bot joga sozinho:", ch.estado.partida.lances.map((l) => l.san).join(" "));

/* ---------------------------------------------------------------- chat e torcida */
const [a1, a2] = criarParLocal();
host.novaConexao(a1, { id: "v" });
const cv = new ClienteSala({ transporte: a2, meuId: "v", meuNome: "Vera" });
await cv.iniciar(); await espera();
const chats = [], torcidas = [], avisosV = [];
ch.on("chat", (m) => chats.push(m));
ch.on("torcida", (m) => torcidas.push(m));
cv.on("aviso", (t) => avisosV.push(t));
cv.chat("Oi! 👋"); cv.chat("spam"); await espera();
assert.deepEqual(chats.filter((m) => m.de === "v").map((m) => m.texto), ["Oi! 👋"], "anti-spam do chat");
ch.torcer("brancas"); await espera();
assert.equal(torcidas.length, 0, "quem joga não torce");
cv.torcer("pretas"); await espera();
assert.deepEqual(torcidas.map((t) => [t.de, t.cor]), [["v", "pretas"]], "torcida chega para todos");
cv.torcer("brancas"); await espera();
assert.equal(torcidas.length, 1, "30 s entre torcidas");
assert.ok(avisosV.some((t) => /torcer de novo/.test(t)), "avisa quanto falta");
host.torcidaEm.set("v", Date.now() - CONFIG.TORCIDA_INTERVALO_MS - 1);
cv.torcer("brancas"); await espera();
assert.equal(torcidas.length, 2, "depois de 30 s pode de novo");
console.log("✔ chat com anti-spam e torcida a cada 30 s");

/* ---------------------------------------------------------------- gente na fila: bot sai no fim */
cv.entrarFila(); await espera();
assert.deepEqual(e.fila, ["v"]);
assert.ok(corDe(e, botId), "bot continua durante a partida");
ch.desistir(); await espera(); // humano perde para o bot — mesmo assim o bot sai
await ate(() => !corDe(e, botId), "bot saiu da mesa");
assert.equal(e.participantes[botId], undefined, "bot saiu da sala");
assert.ok(chats.some((m) => m.de === botId && /👋/.test(m.texto)), "bot se despediu");
const nomeAntes = perfil.nome;
assert.notEqual(host.bot.nome, nomeAntes, "quem voltar é outra pessoa");
botId = host.bot.id;
await ate(() => e.chamada?.id === "v", "Vera chamada");
cv.responderChamada(true); await espera();
assert.ok(corDe(e, "v") && corDe(e, "h"), "Vera e Gabriel na mesa");
assert.ok(host.partidaEmAndamento(), "partida entre gente começou");
await espera(150);
assert.ok(!corDe(e, botId), "bot não volta com a mesa cheia");
console.log("✔ fila: o bot deu lugar e a Vera sentou");

/* ---------------------------------------------------------------- assento vago: bot volta */
cv.desistir(); await espera();
cv.levantar(); await espera();
assert.ok(!corDe(e, "v"));
await ate(() => corDe(e, botId), "bot voltou");
assert.notEqual(e.participantes[botId].nome, nomeAntes, "voltou com outro nome");
await ate(() => host.partidaEmAndamento(), "nova partida contra o bot");
console.log("✔ assento vago: o bot voltou para segurar o Gabriel");

/* ---------------------------------------------------------------- revanche do bot */
ch.desistir(); await espera();
assert.ok(e.revanche.length === 0 || e.revanche.includes(botId));
await ate(() => e.revanche.includes(botId), "bot pediu revanche");
const lancesAntes = host.motor;
ch.pedirRevanche(); await espera();
assert.notEqual(host.motor, lancesAntes, "revanche começou");
assert.ok(host.partidaEmAndamento());
console.log("✔ bot pede revanche");

// passaram as 2 h dessa pessoa: no fim da partida ela vai embora e outra senta
const nomeVelho = host.bot.nome, idVelho = host.bot.id;
host.bot.trocaEm = 0;
ch.desistir(); await espera();
await ate(() => !e.participantes[idVelho], "pessoa antiga saiu");
await ate(() => host.bot.cor && host.bot.nome !== nomeVelho, "outra pessoa sentou");
assert.ok(host.partidaEmAndamento() || e.mesa.brancas && e.mesa.pretas);
console.log(`✔ 2 h depois: ${nomeVelho} saiu e ${host.bot.nome} sentou`);
await host.encerrar();

/* ---------------------------------------------------------------- Chess TPS contra o bot */
const T = obterRegras("tps");
const pt = { ...mesas[3], variante: "tps", tempo: "livre", nivel: "muitoFacil" };
const ht = new HostSala({ banco, salaId: "BOT002", meuId: "h", meuNome: "Gabriel", bot: pt,
  config: { nome: pt.nomeMesa, variante: "tps", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
ht.bot.ritmo = 0.01;
ht.bot.aoPublicar = () => {}; // o bot fica parado: o teste monta o duelo na mão
const ct = new ClienteSala({ transporte: await ht.iniciar(), meuId: "h", meuNome: "Gabriel" });
await ct.iniciar();
ct.sentar(); await espera();
const eT = ht.estado;
const corBot = corDe(eT, pt.id), corH = corDe(eT, "h");
const m = ht.motor;
const jogar = (j, cor) => { assert.ok(m.jogar(j, cor).ok, JSON.stringify(j)); ht.publicar(); };
// brancas e4, pretas d5, brancas exd5 → confronto para as pretas
jogar({ de: "e2", para: "e4" }, "brancas");
jogar({ de: "d7", para: "d5" }, "pretas");
jogar({ de: "e4", para: "d5" }, "brancas");
assert.ok(m.responder({ confrontar: true }, "pretas").ok); ht.publicar();
const d = T.duelo(m.estado);
assert.ok(d && ht.duelo?.bot === corBot, "juiz no modo bot");
const atacanteEhHumano = d.atacante === corH;
ct.tiroteio({ d: d.id, k: "resultadoBot", ha: 5, hb: 7 }); await espera();
assert.ok(T.duelo(m.estado), "resultado sem ninguém caído é ignorado");
ct.tiroteio({ d: d.id, k: "resultadoBot", ha: 999, hb: 0 }); await espera();
assert.equal(T.duelo(m.estado), null, "duelo resolvido pelo resultado do humano");
const casa = T.pecas(m.estado).d5;
assert.equal(casa?.cor, "brancas", "atacante venceu e tomou d5");
console.log(`✔ Chess TPS contra o bot: resultado da tela do humano (${atacanteEhHumano ? "humano atacou" : "bot atacou"})`);
await ht.encerrar();

console.log("\nMesas com bot, chat e torcida: tudo certo ✔");
process.exit(0);
