/**
 * Chess TPS online: o host é o juiz do tiroteio ao vivo (rode: node testes/tpsOnline.teste.js).
 * Confronto → duelo → os dois ficam "pronto" → "comecar" → tiros repassados ao
 * adversário com o dano limitado → quem zera perde → "fim" e resultado no tabuleiro.
 */
import assert from "node:assert/strict";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";
import { obterRegras } from "../js/regras/index.js";
import { ARMAS, REGRAS_TPS as RT } from "../js/regras/tpsDados.js";
import { INTRO_MS } from "../js/sala/dueloSala.js";

const T = obterRegras("tps");
const banco = {
  agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
  aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
};
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
globalThis.location = { search: "" };

const host = new HostSala({ banco, salaId: "TPS001", meuId: "h", meuNome: "Host",
  config: { nome: "TPS", variante: "tps", tempo: "5+0", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
assert.equal(host.estado.config.variante, "tps", "sala de Chess TPS online existe");
const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
await ch.iniciar();
const [a, b] = criarParLocal();
host.novaConexao(a, { id: "a" });
const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
await ca.iniciar(); await espera();
const [x, y] = criarParLocal();
host.novaConexao(x, { id: "v" });
const cv = new ClienteSala({ transporte: y, meuId: "v", meuNome: "Vera" });
await cv.iniciar(); await espera();
ch.sentar("brancas"); await espera();
ca.sentar(); await espera();

const caixa = { h: [], a: [], v: [] };
ch.on("tt", (m) => caixa.h.push(m));
ca.on("tt", (m) => caixa.a.push(m));
cv.on("tt", (m) => caixa.v.push(m));
const ultima = (c, k) => caixa[c].filter((m) => m.k === k).at(-1);

const est = (c) => T.desserializar(c.estado.partida.tabuleiro);
for (const [c, de, para] of [[ch, "e2", "e4"], [ca, "d7", "d5"], [ch, "e4", "d5"]]) { c.jogar({ de, para }); await espera(); }
assert.equal(T.pendencia(est(ca)).tipo, "confronto");
ca.responder({ confrontar: true }); await espera();
const d = T.duelo(est(ca));
assert.ok(d, "duelo no estado de todos");
assert.equal(d.a.cor, "brancas"); assert.equal(d.b.cor, "pretas");

// ainda não começou: tiro antes do "comecar" é ignorado
ch.tiroteio({ d: d.id, k: "tiro", a: 5 }); await espera();
assert.equal(caixa.a.length, 0, "nada repassado antes do começo");

// os dois carregaram → comecar com a contagem e o tempo inteiro
ch.tiroteio({ d: d.id, k: "pronto" }); await espera();
assert.equal(ultima("h", "comecar"), undefined, "espera os dois");
ca.tiroteio({ d: d.id, k: "pronto" }); await espera();
for (const c of ["h", "a"]) {
  const m = ultima(c, "comecar");
  assert.ok(m, `comecar chegou para ${c}`);
  assert.ok(m.luta > INTRO_MS - 200 && m.luta <= INTRO_MS);
  assert.equal(m.tempo, RT.TEMPO * 1000);
}
assert.equal(caixa.v.length, 0, "espectador não recebe o tiroteio");
host.duelo.inicioLuta = Date.now(); // pula a contagem 3-2-1

// posição e tiro vão para o adversário (não voltam para quem mandou)
ca.tiroteio({ d: d.id, k: "pos", p: 2, e: true, lixo: "<b>" }); await espera();
assert.deepEqual(ultima("h", "pos"), { tipo: "tt", k: "pos", p: 2, e: true, d: d.id });
assert.equal(ultima("a", "pos"), undefined);

// peão (pistola) acerta a cabeça do peão preto; dano absurdo é limitado ao máximo da arma
const max = Math.ceil(ARMAS.p.dano * ARMAS.p.tiros * RT.CABECA_MULT);
ch.tiroteio({ d: d.id, k: "tiro", f: [[0, 1.2, -9.5]], b: [], a: 9999, c: true }); await espera();
const tiro = ultima("a", "tiro");
assert.equal(tiro.a, max, "dano limitado ao que a arma faz");
assert.deepEqual(tiro.f, [[0, 1.2, -9.5]]);
assert.equal(host.duelo.hp.b, d.b.hp - max);
// bazuca não é a arma do peão: explosão é ignorada
ch.tiroteio({ d: d.id, k: "explosao", p: [0, 0, 0], a: 40 }); await espera();
assert.equal(ultima("a", "explosao").a, undefined, "explosão sem bazuca não fere");
assert.equal(host.duelo.hp.b, d.b.hp - max);

// mais tiros até zerar a vida das pretas
let n = 0;
while (T.pendencia(est(ch)) && n++ < 50) { ch.tiroteio({ d: d.id, k: "tiro", a: 10, c: false }); await espera(); }
const fim = ultima("a", "fim");
assert.ok(fim, "fim chegou");
assert.equal(fim.hpB, 0);
assert.equal(fim.hpA, d.a.hp, "ninguém acertou as brancas");
assert.deepEqual(ultima("h", "fim"), fim, "o mesmo fim para os dois");
const e1 = est(cv);
assert.equal(T.pendencia(e1), null, "duelo resolvido no estado");
assert.equal(T.pecas(e1).d5.cor, "brancas", "atacante venceu e tomou a casa");
assert.equal(host.duelo, null, "juiz fechado");
const lance = cv.estado.partida.lances.at(-1);
assert.ok(lance.batalha?.capturou);
assert.equal(ch.estado.partida.relogio.rodando, true, "relógio volta");

// tiro depois do fim não faz nada
const antes = caixa.a.length;
ch.tiroteio({ d: d.id, k: "tiro", a: 10 }); await espera();
assert.equal(caixa.a.length, antes);

// ── segundo duelo: ninguém acerta e o tempo acaba → empate de vida, a defesa vence
// 2...Dxd5 (dama preta come o peão); brancas confrontam
ca.jogar({ de: "d8", para: "d5" }); await espera();
assert.equal(T.pendencia(est(ch))?.tipo, "confronto");
ch.responder({ confrontar: true }); await espera();
const d2 = T.duelo(est(ch));
assert.ok(d2 && d2.id !== d.id);
assert.equal(d2.atacante, "pretas");
const juiz = host.duelo;
juiz.comecar();                 // prazo de "pronto" esgotado: começa assim mesmo
ca.tiroteio({ d: d2.id, k: "pronto" }); await espera();
assert.ok(ultima("a", "comecar") && ultima("a", "comecar").luta <= INTRO_MS, "atrasado recebe o que sobra");
juiz.tempoAcabou();            // relógio zerou com a vida cheia dos dois
await espera();
const fim2 = ultima("h", "fim");
assert.match(fim2.motivo, /tempo/);
const e2 = est(ch);
assert.equal(T.pendencia(e2), null);
assert.equal(T.pecas(e2).d5.cor, "brancas", "empate de vida: o defensor segura a casa");

await host.encerrar();
console.log("✔ testes do Chess TPS online passaram");
process.exit(0);
