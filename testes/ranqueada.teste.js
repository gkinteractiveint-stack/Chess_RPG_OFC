/**
 * Testes da ranqueada: elos e troféus, busca de partida (pareia dois, ninguém
 * pareado duas vezes, cancelar, jogador da mesa quando ninguém aparece),
 * troféus no perfil (uma vez só, com rebaixamento) e a sala ranqueada no host.
 * Rodar: node testes/ranqueada.teste.js
 */
import assert from "node:assert/strict";
import { eloDe, trofeusDaPartida, aplicarTrofeus, combinam, ELOS, MODOS_RANQUEADA } from "../js/perfil/elos.js";
import { BuscaRanqueada } from "../js/lobby/buscaRanqueada.js";
import { registrarRanqueada, ranqueadaAtual, normalizarPerfil, mesclarPerfis } from "../js/perfil/perfil.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------- elos */
{
  assert.equal(eloDe(0).nome, "Ferro IV");
  assert.equal(eloDe(99).nome, "Ferro IV");
  assert.equal(eloDe(100).nome, "Ferro III");
  assert.equal(eloDe(399).nome, "Ferro I");
  assert.equal(eloDe(400).nome, "Bronze IV");
  assert.equal(eloDe(1450).nome, "Ouro II");
  assert.equal(eloDe(2800).nome, "Mestre");
  assert.equal(eloDe(3300).nome, "Grão-Mestre");
  assert.equal(eloDe(9999).nome, "Desafiante");
  assert.equal(eloDe(9999).proximo, null);
  assert.equal(ELOS.map((e) => e.nome).slice(0, 4).join(","), "Ferro,Bronze,Prata,Ouro");
  assert.deepEqual(MODOS_RANQUEADA, ["classico", "gigante", "tps", "clashing"]);

  assert.equal(trofeusDaPartida("vitoria"), 30);
  assert.equal(trofeusDaPartida("vitoria", { afogamento: true }), 19);
  assert.equal(trofeusDaPartida("derrota", { meus: 500, adversario: 500 }), -28);
  assert.equal(trofeusDaPartida("derrota", { afogamento: true }), -19);
  assert.equal(trofeusDaPartida("empate"), 12);
  const perdeMais = trofeusDaPartida("derrota", { meus: 900, adversario: 500 });
  const perdeMenos = trofeusDaPartida("derrota", { meus: 500, adversario: 900 });
  assert.ok(perdeMais <= -29 && perdeMais >= -32 && perdeMenos >= -27 && perdeMenos <= -24, `${perdeMais} ${perdeMenos}`);

  // rebaixamento: perdeu abaixo do começo do elo, cai de elo (nunca abaixo de 0)
  assert.equal(aplicarTrofeus(410, -28), 382);
  assert.equal(aplicarTrofeus(520, -28), 492);
  assert.equal(aplicarTrofeus(0, -28), 0);

  // combinar: no começo só troféus e sequência parecidos; depois, mesmo elo ou vizinho
  const a = { trofeus: 500, seq: 0 }, b = { trofeus: 580, seq: 0 }, c = { trofeus: 500, seq: 5 }, d = { trofeus: 1250, seq: 0 };
  assert.ok(combinam(a, b, 0));
  assert.ok(!combinam(a, c, 0), "sequência diferente espera um pouco");
  assert.ok(combinam(a, c, 8000));
  assert.ok(!combinam(a, d, 60000), "Bronze × Ouro nunca");
  console.log("✔ elos, troféus, rebaixamento e combinação");
}

/* ---------------------------------------------------------- banco em memória */
function bancoMemoria() {
  const dados = {};
  const ouvintes = new Set();
  const partes = (c) => c.split("/").filter(Boolean);
  const pegar = (c) => partes(c).reduce((o, k) => (o == null ? undefined : o[k]), dados) ?? null;
  const pôr = (c, v) => {
    const ps = partes(c);
    let o = dados;
    for (const k of ps.slice(0, -1)) o = o[k] ??= {};
    if (v === null || v === undefined) delete o[ps.at(-1)];
    else o[ps.at(-1)] = structuredClone(v);
  };
  const avisar = (c) => {
    for (const l of ouvintes) {
      if (c.startsWith(l.c) || l.c.startsWith(c)) queueMicrotask(() => l.ativo && l.fn(structuredClone(pegar(l.c))));
    }
  };
  return {
    dados,
    agora: () => Date.now(),
    ler: async (c) => structuredClone(pegar(c)),
    gravar: async (c, v) => { pôr(c, v); avisar(c); },
    atualizar: async (c, v) => { for (const [k, x] of Object.entries(v)) pôr(`${c}/${k}`, x); avisar(c); },
    remover: async (c) => { pôr(c, null); avisar(c); },
    ouvir: (c, fn) => {
      const l = { c, fn, ativo: true };
      ouvintes.add(l);
      queueMicrotask(() => l.ativo && fn(structuredClone(pegar(c))));
      return () => { l.ativo = false; ouvintes.delete(l); };
    },
    ouvirFilhos: () => () => {},
    aoDesconectar: async () => {},
    cancelarAoDesconectar: async () => {},
    transacao: async (c, fn) => {
      await espera(Math.random() * 8); // corrida de verdade entre dois aparelhos
      const novo = fn(structuredClone(pegar(c)));
      if (novo === undefined) return { confirmada: false, valor: pegar(c) };
      pôr(c, novo);
      avisar(c);
      return { confirmada: true, valor: novo };
    },
  };
}

const buscar = (banco, eu, o = {}) => new Promise((resolver) => {
  const b = new BuscaRanqueada({ banco, eu, variante: "classico", botEmMs: o.botEmMs ?? 60000, aoAchar: (par) => resolver({ b, par }) });
  b.iniciar();
  o.guardar?.(b);
});

/* ---------------------------------------------------------- busca */
{
  // dois procurando, parecidos: viram um par (um host, um cliente, mesmo código, cores opostas)
  const banco = bancoMemoria();
  const [x, y] = await Promise.all([
    buscar(banco, { id: "aaa", nome: "Ana", trofeus: 500, seq: 0 }),
    buscar(banco, { id: "bbb", nome: "Beto", trofeus: 540, seq: 1 }),
  ]);
  assert.equal(x.par.codigo, y.par.codigo);
  assert.deepEqual([x.par.papel, y.par.papel].sort(), ["cliente", "host"]);
  assert.notEqual(x.par.cor, y.par.cor);
  assert.equal(x.par.adv.nome, "Beto");
  assert.equal(y.par.adv.trofeus, 500);
  await espera(30);
  assert.deepEqual(banco.dados.ranked?.fila?.classico ?? {}, {}, "os tickets saem da fila");
  console.log("✔ busca: dois jogadores viram um par");
}
{
  // três procurando: um par só; o terceiro continua e, sem ninguém, vem alguém da mesa
  const banco = bancoMemoria();
  const achados = [];
  const p = ["c1", "c2", "c3"].map((id, i) => buscar(banco, { id, nome: id, trofeus: 300 + i * 10, seq: 0 }, { botEmMs: 3500 }).then((r) => achados.push(r)));
  await Promise.all(p);
  const pares = achados.filter((r) => !r.par.bot);
  const mesa = achados.filter((r) => r.par.bot);
  assert.equal(pares.length, 2);
  assert.equal(mesa.length, 1);
  assert.equal(pares[0].par.codigo, pares[1].par.codigo);
  console.log("✔ busca: três jogadores → um par e o terceiro joga com alguém da mesa");
}
{
  // muito longe no ranking: não pareia nunca; cada um recebe alguém da mesa
  const banco = bancoMemoria();
  const [x, y] = await Promise.all([
    buscar(banco, { id: "f1", nome: "Ferro", trofeus: 50, seq: 0 }, { botEmMs: 1500 }),
    buscar(banco, { id: "o1", nome: "Ouro", trofeus: 1300, seq: 0 }, { botEmMs: 1500 }),
  ]);
  assert.ok(x.par.bot && y.par.bot);
  console.log("✔ busca: elos distantes não se encontram (ninguém fica sem partida)");
}
{
  // cancelar tira o ticket e não chama ninguém
  const banco = bancoMemoria();
  let b = null, achou = false;
  buscar(banco, { id: "z", nome: "Zé", trofeus: 0, seq: 0 }, { botEmMs: 600, guardar: (x) => { b = x; } }).then(() => { achou = true; });
  await espera(100);
  assert.ok(banco.dados.ranked.fila.classico.z);
  b.cancelar();
  await espera(1200);
  assert.equal(achou, false);
  assert.equal(banco.dados.ranked.fila.classico.z, undefined);
  console.log("✔ busca: cancelar para tudo");
}

/* ---------------------------------------------------------- perfil */
{
  assert.equal(ranqueadaAtual().trofeus, 0);
  let r = registrarRanqueada({ chave: "k1", resultado: "vitoria", trofeusAdversario: 0, adversario: "Ana", variante: "classico" });
  assert.equal(r.delta, 30);
  assert.equal(registrarRanqueada({ chave: "k1", resultado: "vitoria" }), null, "a mesma partida não conta duas vezes");
  r = registrarRanqueada({ chave: "k2", resultado: "derrota", afogamento: true });
  assert.equal(r.delta, -19);
  r = registrarRanqueada({ chave: "k3", resultado: "empate" });
  assert.equal(r.delta, 12);
  for (let i = 0; i < 13; i++) registrarRanqueada({ chave: `v${i}`, resultado: "vitoria" });
  let q = ranqueadaAtual();
  assert.equal(q.trofeus, 23 + 13 * 30); // 413: Bronze
  assert.equal(q.seq, 13);
  assert.equal(eloDe(q.trofeus).elo.id, "bronze");
  r = registrarRanqueada({ chave: "d1", resultado: "derrota" });
  assert.equal(r.depois, 385, "Bronze → Ferro: rebaixado");
  assert.ok(r.caiu);
  assert.equal(r.eloDepois.nome, "Ferro I");
  q = ranqueadaAtual();
  assert.equal(q.seq, 0);
  assert.equal(q.v, 14);
  assert.equal(q.hist[0].resultado, "derrota");
  // perfil velho sem ranqueada ganha uma zerada; mesclar fica com a de mais troféus
  assert.equal(normalizarPerfil({ v: 1 }).ranq.trofeus, 0);
  const m = mesclarPerfis({ v: 1, ranq: { trofeus: 900 } }, { v: 1, ranq: { trofeus: 300 } });
  assert.equal(m.ranq.trofeus, 900);
  console.log("✔ perfil: troféus, uma vez por partida, rebaixamento e sequência");
}

/* ---------------------------------------------------------- sala ranqueada */
{
  const banco = bancoMemoria();
  globalThis.location ??= { search: "" };
  const host = new HostSala({
    banco, salaId: "RANK01", meuId: "h", meuNome: "Host",
    config: {
      nome: "Ranqueada", variante: "classico", tempo: "10+0", privada: true, vagasFila: 0, permiteEspectadores: false, rotacao: "vencedorFica",
      ranqueada: { jogadores: { h: { nome: "Host", trofeus: 0, seq: 0, cor: "pretas" }, a: { nome: "Ana", trofeus: 10, seq: 0, cor: "brancas" } } },
    },
  });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  ch.sentar("brancas"); // pede brancas, mas a busca sorteou pretas
  await espera();
  assert.equal(host.estado.mesa.pretas, "h");
  assert.equal(host.estado.mesa.brancas, null);

  // estranho tenta entrar: recusado
  const [x1, x2] = criarParLocal();
  host.novaConexao(x1, { id: "intruso" });
  const intruso = new ClienteSala({ transporte: x2, meuId: "intruso", meuNome: "Intruso" });
  intruso.iniciar().catch(() => {});
  await espera(50);
  assert.equal(host.estado.participantes.intruso, undefined);

  const [a1, a2] = criarParLocal();
  host.novaConexao(a1, { id: "a" });
  const ca = new ClienteSala({ transporte: a2, meuId: "a", meuNome: "Ana" });
  await ca.iniciar(); await espera();
  ca.sentar("pretas"); await espera();
  assert.equal(host.estado.mesa.brancas, "a");
  assert.ok(host.motor, "os dois sentados: começou");
  ca.desistir(); await espera();
  assert.ok(host.motor.resultado);
  ch.pedirRevanche(); ca.pedirRevanche(); await espera();
  assert.equal(host.estado.revanche.length, 0, "sem revanche na ranqueada");
  await host.encerrar();
  console.log("✔ sala: só os dois da busca, cada um na sua cor, sem revanche");
}

console.log("\nRanqueada: tudo certo ✔");
process.exit(0);
