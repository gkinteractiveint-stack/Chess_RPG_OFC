/**
 * Testes do perfil do jogador: moedas por partida, sem pagar duas vezes,
 * contagem de batalhas pelo histórico e a lojinha.
 * Rodar: node testes/perfil.teste.js
 */
import assert from "node:assert/strict";
import {
  registrarPartida, obterPerfil, comprar, equipar, contarBatalhas, possui,
  normalizarPerfil, mesclarPerfis, perfilVisitante, substituirPerfil,
} from "../js/perfil/perfil.js";
import { RECOMPENSAS as R, ITEM } from "../js/perfil/catalogo.js";

// perfil novo
let p = obterPerfil();
assert.equal(p.moedas, R.INICIAIS);
assert.equal(p.equipado.tabuleiro, "tab-classico");

// batalhas: brancas atacam no lance 0 e vencem; pretas atacam no lance 3 e perdem (defesa = brancas)
assert.deepEqual(contarBatalhas(["exd5⚔✔", "e5", "Nf3", "Qxd4⚔✖", "a3", "bxa3⚔✔"], "brancas"), { v: 2, d: 1 });
assert.deepEqual(contarBatalhas(["exd5⚔✔", "e5", "Nf3", "Qxd4⚔✖", "a3", "bxa3⚔✔"], "pretas"), { v: 1, d: 2 });

// vitória contra o bot difícil, com 2 batalhas: base + batalhas + 1ª vitória do dia
let r = registrarPartida({ modo: "bot", nivel: "dificil", resultado: "vitoria", lances: 30, batalhas: { v: 2, d: 1 }, tipoFim: "xequeMate" });
assert.equal(r.total, R.BOT.dificil + 2 * R.BATALHA_VENCIDA + R.PRIMEIRA_VITORIA_DIA);
p = obterPerfil();
assert.equal(p.moedas, R.INICIAIS + r.total);
assert.equal(p.stats.vitorias, 1);
assert.equal(p.stats.xequeMates, 1);
assert.equal(p.stats.bot.dificil.v, 1);
assert.equal(p.stats.batalhasV, 2);

// segunda vitória no mesmo dia: sem bônus diário
r = registrarPartida({ modo: "bot", nivel: "facil", resultado: "vitoria", lances: 20 });
assert.equal(r.total, R.BOT.facil);

// desistir logo de cara não paga participação
r = registrarPartida({ modo: "bot", nivel: "medio", resultado: "derrota", lances: 2 });
assert.equal(r.total, 0);
assert.equal(obterPerfil().stats.seqAtual, 0);
assert.equal(obterPerfil().stats.derrotas, 1);

// online: mesma partida não paga duas vezes; regicídio paga bônus
r = registrarPartida({ modo: "online", resultado: "vitoria", lances: 40, chave: "sala:abc", tipoFim: "regicidio", batalhas: { v: 1, d: 0 } });
assert.equal(r.total, R.ONLINE_VITORIA + R.BATALHA_VENCIDA + R.REI_DERRUBADO);
assert.equal(registrarPartida({ modo: "online", resultado: "vitoria", lances: 40, chave: "sala:abc" }), null);
assert.equal(obterPerfil().stats.online.v, 1);
assert.equal(obterPerfil().stats.reisDerrubados, 1);

// empate paga a fração
r = registrarPartida({ modo: "online", resultado: "empate", lances: 50, chave: "sala:def" });
assert.equal(r.total, Math.round(R.ONLINE_VITORIA * R.EMPATE_FRACAO));

// loja: sem saldo → erro; com saldo → compra e já equipa
const saldo = obterPerfil().moedas;
assert.ok(comprar("ti-lenda").erro, "Lenda custa mais do que o saldo");
assert.equal(obterPerfil().moedas, saldo);
assert.ok(comprar("av-oculos").ok);
assert.equal(obterPerfil().moedas, saldo - ITEM["av-oculos"].preco);
assert.equal(obterPerfil().equipado.avatar, "av-oculos");
assert.ok(comprar("av-oculos").erro, "não compra duas vezes");
assert.ok(equipar("av-dragao").erro, "não equipa o que não tem");
assert.ok(equipar("av-sorriso").ok);
assert.ok(possui("av-oculos"));
assert.equal(obterPerfil().historico.length, 5); // a repetida não entrou

// ---------------- nuvem: perfil lido do banco (listas viram objetos, vazias somem)
const doBanco = normalizarPerfil({ v: 1, moedas: 10, possui: { 0: "tab-ouro" }, stats: { vitorias: 2 } });
assert.ok(Array.isArray(doBanco.historico) && doBanco.historico.length === 0);
assert.ok(Array.isArray(doBanco.chaves));
assert.ok(doBanco.possui.includes("tab-ouro") && doBanco.possui.includes("tab-classico"));
assert.equal(doBanco.stats.vitorias, 2);
assert.equal(doBanco.stats.derrotas, 0);
assert.deepEqual(doBanco.stats.online, { v: 0, d: 0, e: 0 });
assert.equal(doBanco.bonusInicial, R.INICIAIS, "perfil antigo já ganhou as boas-vindas");
assert.equal(normalizarPerfil(null), null);

// visitante entrando numa conta existente: soma tudo, menos as boas-vindas do visitante
const conta = normalizarPerfil({
  v: 1, contaUid: "u1", moedas: 300, moedasGanhas: 900, bonusInicial: 50, possui: ["tab-ouro"],
  equipado: { tabuleiro: "tab-ouro" },
  stats: { partidas: 10, vitorias: 6, derrotas: 3, empates: 1, seqAtual: 2, seqMelhor: 4, bot: { medio: { v: 6, d: 3, e: 1 } }, online: { v: 0, d: 0, e: 0 } },
  historico: [{ data: 100, modo: "bot", resultado: "vitoria", moedas: 20 }],
});
const visit = normalizarPerfil({
  v: 1, moedas: 120, moedasGanhas: 150, bonusInicial: 50, possui: ["av-raposa"],
  stats: { partidas: 3, vitorias: 2, derrotas: 1, seqMelhor: 2, bot: { medio: { v: 1, d: 1, e: 0 }, facil: { v: 1, d: 0, e: 0 } }, online: { v: 0, d: 0, e: 0 } },
  historico: [{ data: 200, modo: "bot", resultado: "vitoria", moedas: 10 }],
});
const m = mesclarPerfis(conta, visit);
assert.equal(m.moedas, 300 + 70);
assert.equal(m.moedasGanhas, 900 + 100);
assert.equal(m.stats.partidas, 13);
assert.equal(m.stats.vitorias, 8);
assert.equal(m.stats.seqMelhor, 4);
assert.equal(m.stats.seqAtual, 2, "sequência atual é a da conta");
assert.deepEqual(m.stats.bot.medio, { v: 7, d: 4, e: 1 });
assert.deepEqual(m.stats.bot.facil, { v: 1, d: 0, e: 0 });
assert.ok(m.possui.includes("tab-ouro") && m.possui.includes("av-raposa"));
assert.equal(m.equipado.tabuleiro, "tab-ouro", "visual da conta continua");
assert.equal(m.historico[0].data, 200, "histórico em ordem do mais novo");
assert.equal(m.contaUid, "u1");

// visitante que gastou as boas-vindas não deixa a conta negativa
assert.equal(mesclarPerfis(conta, { ...visit, moedas: 20 }).moedas, 300);

// ao sair da conta: visitante sem boas-vindas (sair/entrar não dá moeda grátis)
const vazio = perfilVisitante();
assert.equal(vazio.moedas, 0);
assert.equal(vazio.bonusInicial, 0);
assert.equal(mesclarPerfis(conta, vazio).moedas, 300);

// substituirPerfil troca tudo e carimba a hora do salvamento
substituirPerfil(m);
assert.equal(obterPerfil().moedas, 370);
assert.ok(obterPerfil().atualizadoEm > 0);

console.log("✔ testes do perfil e da lojinha passaram");
