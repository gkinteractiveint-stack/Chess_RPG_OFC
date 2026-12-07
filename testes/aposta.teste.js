/**
 * Testes das salas com aposta de fichas 🪙:
 *   • perfil: fichas vão para o pote no início e são pagas UMA vez no fim
 *     (vitória = pote inteiro, empate/afogamento = devolve, derrota = nada);
 *   • host: só senta quem tem fichas, o pote é marcado no estado e fechar a
 *     sala no meio não deixa partida sem resultado.
 * Rodar: node testes/aposta.teste.js
 */
import assert from "node:assert/strict";
import {
  obterPerfil, reservarAposta, apostaFeita, resolverAposta, registrarPartida, substituirPerfil,
} from "../js/perfil/perfil.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";
import { chaveAposta } from "../js/sala/estadoSala.js";

const moedas = () => obterPerfil().moedas;
substituirPerfil({ v: 1, moedas: 100, moedasGanhas: 100, bonusInicial: 50 });

/* ---------------------------------------------------------------- perfil */
// vitória: sai 30 no início, volta 60 no fim → +30 líquido
assert.equal(reservarAposta("a1", 30), 30);
assert.equal(moedas(), 70);
assert.equal(reservarAposta("a1", 30), 0, "a mesma aposta não sai duas vezes (reconexão)");
assert.ok(apostaFeita("a1"));
let r = resolverAposta("a1", "vitoria", "xequeMate");
assert.equal(r.total, 60);
assert.equal(moedas(), 130);
assert.equal(resolverAposta("a1", "vitoria", "xequeMate"), null, "não paga duas vezes");
assert.equal(reservarAposta("a1", 30), 0, "aposta já paga não reabre");

// empate por afogamento: devolve
reservarAposta("a2", 50);
assert.equal(moedas(), 80);
r = resolverAposta("a2", "empate", "afogamento");
assert.equal(r.total, 50);
assert.match(r.linhas[0].texto, /afogamento/);
assert.equal(moedas(), 130);

// derrota: as fichas ficam no pote do adversário
reservarAposta("a3", 40);
r = resolverAposta("a3", "derrota", "xequeMate");
assert.equal(r.total, 0);
assert.ok(r.linhas[0].perda);
assert.equal(moedas(), 90);

// não aposta mais do que tem
assert.equal(reservarAposta("a4", 500), 90);
assert.equal(moedas(), 0);
resolverAposta("a4", "empate", "acordo");
assert.equal(moedas(), 90);

// junto com a recompensa normal da partida online (registrarPartida)
reservarAposta("a5", 20);
r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 30, tipoFim: "xequeMate", chave: "p5", aposta: "a5" });
assert.ok(r.linhas.some((l) => l.valor === 40 && /Aposta ganha/.test(l.texto)));
assert.equal(moedas(), 70 + r.total);
assert.equal(obterPerfil().historico[0].moedas, r.total - 20, "histórico mostra o ganho líquido");
// mesma partida registrada de novo: nada muda
const antes = moedas();
assert.equal(registrarPartida({ modo: "online", resultado: "vitoria", lances: 30, chave: "p5", aposta: "a5" }), null);
assert.equal(moedas(), antes);

/* ------------------------------------------------- defesa anti-farm */
// entrou e desistiu logo: o vencedor NÃO leva o pote, cada um recebe o seu
substituirPerfil({ v: 1, moedas: 100, moedasGanhas: 100, bonusInicial: 50 });
reservarAposta("c1", 50);
r = resolverAposta("c1", "vitoria", "desistencia", 2);
assert.equal(r.total, 50, "partida curta: só devolve");
assert.match(r.linhas[0].texto, /curta/);
assert.equal(moedas(), 100);
reservarAposta("c2", 50);
assert.equal(resolverAposta("c2", "derrota", "abandono", 3).total, 50, "quem saiu cedo também recebe de volta");
assert.equal(moedas(), 100);
// pela partida inteira (registrarPartida): anulada, sem vitória nem estatística
const partidasAntes = obterPerfil().stats.partidas;
reservarAposta("c3", 40);
r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 1, tipoFim: "desistencia", chave: "pc3", aposta: "c3", adversarioId: "x" });
assert.ok(r.anulada);
assert.equal(r.total, 40);
assert.equal(moedas(), 100, "nenhuma moeda criada");
assert.equal(obterPerfil().stats.partidas, partidasAntes, "partida anulada não conta");
// mate rápido (4 lances) também não vale online
r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 4, tipoFim: "xequeMate", chave: "pc4" });
assert.ok(r.anulada);
assert.equal(moedas(), 100);
// partida de verdade (≥ 10 lances) paga o pote normalmente
reservarAposta("c5", 40);
assert.equal(resolverAposta("c5", "vitoria", "desistencia", 12).total, 80);
// vitórias que pagam contra a mesma pessoa: 3 por dia
substituirPerfil({ v: 1, moedas: 0, moedasGanhas: 0, bonusInicial: 50 });
for (let i = 0; i < 3; i++) {
  r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 20, tipoFim: "xequeMate", chave: `pv${i}`, adversarioId: "amigo", adversario: "Amigo" });
  assert.ok(r.linhas.some((l) => /Vitória online/.test(l.texto)), `vitória ${i + 1} paga`);
}
const saldo3 = moedas();
reservarAposta("c6", 10);
r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 20, tipoFim: "xequeMate", chave: "pv3", adversarioId: "amigo", adversario: "Amigo", aposta: "c6" });
assert.ok(!r.linhas.some((l) => /Vitória online/.test(l.texto)), "4ª vitória contra o mesmo não paga");
assert.match(r.aviso, /amanhã/);
assert.equal(moedas(), saldo3 + 10, "mas a aposta vale normal (+10 líquido)");
r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 20, tipoFim: "xequeMate", chave: "pv4", adversarioId: "outro" });
assert.ok(r.linhas.some((l) => /Vitória online/.test(l.texto)), "outro adversário paga");

/* ---------------------------------------------------------------- host */
const dados = {};
const banco = {
  agora: () => Date.now(),
  atualizar: async (c, v) => { dados[c] = { ...(dados[c] || {}), ...v }; },
  gravar: async (c, v) => { dados[c] = v; },
  remover: async (c) => { delete dados[c]; },
  aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {},
  ouvirFilhos: () => () => {},
};
const espera = (ms = 20) => new Promise((ok) => setTimeout(ok, ms));
globalThis.location = { search: "" };

const host = new HostSala({ banco, salaId: "APOST1", meuId: "h", meuNome: "Host",
  config: { nome: "Mesa de aposta", variante: "classico", tempo: "5+0", privada: false, vagasFila: 5, permiteEspectadores: true, rotacao: "vencedorFica", aposta: 50 } });
const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host", saldo: () => 200 });
await ch.iniciar();
ch.sentar("brancas"); await espera();
assert.equal(ch.minhaCor, "brancas");
assert.equal(dados["lobby/APOST1"].aposta, 50, "o lobby mostra o valor da aposta");

function conectar(id, nome, saldo) {
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id });
  return new ClienteSala({ transporte: b, meuId: id, meuNome: nome, saldo: () => saldo });
}
// pobre: 10 fichas, não pode sentar nem entrar na fila
const cp = conectar("p", "Pobre", 10); await cp.iniciar(); await espera();
let aviso = ""; cp.on("aviso", (t) => { aviso = t; });
cp.sentar(); await espera();
assert.equal(cp.minhaCor, null);
assert.match(aviso, /50 fichas/);
cp.entrarFila(); await espera();
assert.equal(cp.minhaPosicaoFila, 0);
// ganhou fichas em outro lugar: agora pode
cp.enviarSaldo(60); await espera();
assert.equal(ch.estado.participantes.p.moedas, 60);
cp.sentar(); await espera();
assert.equal(cp.minhaCor, "pretas");
const e = ch.estado;
assert.deepEqual(e.aposta, { valor: 50, n: 1, brancas: "h", pretas: "p" });
assert.equal(chaveAposta(e), "aposta:APOST1:h:1");

// perdeu a partida e ficou com 10 fichas: a revanche não começa e ele levanta
cp.desistir(); await espera();
cp.enviarSaldo(10); await espera();
ch.pedirRevanche(); cp.pedirRevanche(); await espera();
assert.equal(cp.minhaCor, null, "sem fichas para a revanche: saiu da mesa");
assert.ok(ch.estado.partida.resultado, "não começou partida nova");

// nova partida com outro jogador; o host fecha a sala no meio = abandono dele
const cr = conectar("r", "Rica", 300); await cr.iniciar(); await espera();
cr.sentar(); await espera();
assert.equal(ch.estado.aposta.n, 2, "cada partida tem a sua aposta");
assert.equal(ch.estado.partida.resultado, null);
let resultadoVisto = null;
cr.on("estado", () => { if (cr.estado.partida?.resultado) resultadoVisto = cr.estado.partida.resultado; });
await host.encerrar();
assert.deepEqual(resultadoVisto, { tipo: "abandono", vencedor: "pretas" }, "quem ficou leva o pote");

console.log("✔ testes das apostas (perfil e host) passaram");
