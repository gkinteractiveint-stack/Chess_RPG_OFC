/**
 * Testes do Xadrez Gigante 10×10:
 *   • posição inicial e contagem de lances;
 *   • movimento das peças novas (Arcebispo, Chanceler, Dragão);
 *   • xeque, mate, roque, en passant, promoção;
 *   • partidas aleatórias sem quebrar; bot nos 3 níveis; online pelo host.
 * Rodar: node testes/gigante.teste.js
 */
import assert from "node:assert/strict";
import { Gigante as G } from "../js/regras/gigante.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

const COL = "abcdefghij";
const idx = (c) => COL.indexOf(c[0]) + (Number(c.slice(1)) - 1) * 10;

/** Estado com só as peças pedidas: { "f1": "wk", ... }. */
function pos(pecas, vez = "w", roque = "", ep = null) {
  const tab = Array(100).fill(null);
  for (const [c, p] of Object.entries(pecas)) tab[idx(c)] = p;
  return Object.freeze({ ...G.estadoInicial(), tab, vez, roque, ep: ep ? idx(ep) : null });
}
const destinos = (e, c) => G.jogadasLegais(e, c).map((j) => j.para).sort();
const todas = (e) => Object.keys(G.pecas(e)).flatMap((c) => G.jogadasLegais(e, c));
const jogar = (e, de, para, promocao) => {
  const r = G.aplicar(e, { de, para, promocao });
  assert.ok(!r.erro, `${de}-${para}: ${r.erro}`);
  return r.estado;
};
function perft(e, prof) {
  if (!prof) return 1;
  let n = 0;
  for (const j of todas(e)) n += perft(jogar(e, j.de, j.para, j.promocao ? "q" : undefined), prof - 1);
  return n;
}

/* ---------------------------------------------------------- posição inicial */
{
  const e = G.estadoInicial();
  const p = G.pecas(e);
  assert.equal(Object.keys(p).length, 40, "20 peças de cada lado");
  assert.deepEqual([p.a1.tipo, p.d1.tipo, p.e1.tipo, p.f1.tipo, p.g1.tipo, p.a2.tipo, p.j2.tipo], ["r", "a", "q", "k", "c", "d", "d"]);
  assert.deepEqual([p.f10.tipo, p.f10.cor, p.a9.tipo, p.e9.tipo], ["k", "pretas", "d", "p"]);
  assert.deepEqual(destinos(e, "a2"), ["a3", "a4", "b3", "c4"], "dragão: passos e saltos de 2 (c4 pula por cima do peão b3)");
  assert.deepEqual(destinos(e, "b1"), ["a3", "c3"]);
  assert.equal(todas(e).length, 32);
  assert.equal(perft(e, 2), 32 * 32, "simetria: 1024 na profundidade 2");
  console.log("✔ posição inicial");
}

/* ---------------------------------------------------------- peças novas */
{
  // Arcebispo em e5 com tabuleiro vazio: diagonais + cavalo
  const a = pos({ e5: "wa", a1: "wk", j10: "bk" });
  const da = destinos(a, "e5");
  for (const c of ["d4", "b2", "i9", "f4", "h2", "d7", "c6", "g6", "f7", "c4", "g4", "d3", "f3"]) assert.ok(da.includes(c), `arcebispo ${c}`);
  assert.ok(!da.includes("e6") && !da.includes("e9"), "arcebispo não anda reto");
  // Chanceler: reto + cavalo
  const c = pos({ e5: "wc", a1: "wk", j10: "bk" });
  const dc = destinos(c, "e5");
  for (const x of ["e10", "e1", "a5", "j5", "d7", "f3", "g6", "c4"]) assert.ok(dc.includes(x), `chanceler ${x}`);
  assert.ok(!dc.includes("f6"), "chanceler não anda na diagonal");
  // Dragão: 8 vizinhas + 8 saltos de 2, pulando por cima
  const d = pos({ e5: "wd", e6: "bp", f6: "wp", a1: "wk", j10: "bk" });
  const dd = destinos(d, "e5");
  assert.ok(dd.includes("e6"), "captura vizinho");
  assert.ok(dd.includes("e7") && dd.includes("g7"), "salta por cima de amigo e inimigo");
  assert.ok(!dd.includes("f6"), "não captura a própria peça");
  assert.ok(!dd.includes("e8") && !dd.includes("f7"), "não anda 3 nem como cavalo");
  assert.equal(dd.length, 15);
  // Dragão dá xeque com o salto
  const x = pos({ f1: "wk", f3: "bd", f2: "wp", j10: "bk" });
  assert.equal(G.casaEmXeque(x), "f1", "salto do dragão ataca por cima do peão");
  console.log("✔ Arcebispo, Chanceler e Dragão");
}

/* ---------------------------------------------------------- xeque, mate, roque */
{
  // mate com duas torres na fileira 10
  let e = pos({ f1: "wk", a9: "wr", b8: "wr", f10: "bk" });
  e = jogar(e, "b8", "b10");
  assert.ok(G.historico(e).at(-1).endsWith("#"));
  assert.deepEqual(G.resultado(e), { tipo: "xequeMate", vencedor: "brancas" });
  // afogamento
  const af = pos({ a10: "bk", c9: "wq", j1: "wk" }, "b");
  assert.deepEqual(G.resultado(af), { tipo: "afogamento", vencedor: null });
  // não pode deixar o rei em xeque (peça cravada)
  const crav = pos({ f1: "wk", f3: "wn", f10: "br", a10: "bk" });
  assert.deepEqual(destinos(crav, "f3"), [], "cavalo cravado não anda");
  // roque dos dois lados
  const r = pos({ f1: "wk", a1: "wr", j1: "wr", f10: "bk" }, "w", "KQ");
  assert.ok(destinos(r, "f1").includes("h1") && destinos(r, "f1").includes("d1"));
  const rk = jogar(r, "f1", "h1");
  assert.equal(G.pecas(rk).g1.tipo, "r");
  assert.equal(rk.roque, "");
  const rq = jogar(r, "f1", "d1");
  assert.equal(G.pecas(rq).e1.tipo, "r");
  assert.equal(G.historico(rq).at(-1), "O-O-O");
  // roque proibido passando por casa atacada (g1 atacada pela torre preta)
  const ra = pos({ f1: "wk", j1: "wr", g10: "br", a10: "bk" }, "w", "K");
  assert.ok(!destinos(ra, "f1").includes("h1"));
  // en passant e promoção em peça nova
  const ep = jogar(pos({ f1: "wk", e7: "wp", a10: "bk", d9: "bp" }, "b"), "d9", "d7");
  assert.ok(destinos(ep, "e7").includes("d8"));
  assert.equal(G.pecas(jogar(ep, "e7", "d8")).d7, undefined);
  const pr = G.jogadasLegais(pos({ f1: "wk", c9: "wp", a1: "bk" }), "c9")[0];
  assert.deepEqual(pr.opcoesPromocao, ["q", "c", "a", "r", "d", "b", "n"]);
  assert.equal(G.pecas(jogar(pos({ f1: "wk", c9: "wp", a1: "bk" }), "c9", "c10", "d")).c10.tipo, "d");
  // desambiguação na notação
  const dz = jogar(pos({ f1: "wk", a5: "wr", e5: "wr", j10: "bk" }), "a5", "c5");
  assert.equal(G.historico(dz).at(-1), "Rac5");
  console.log("✔ xeque, mate, afogamento, cravada, roque, en passant, promoção");
}

/* ---------------------------------------------------------- partidas aleatórias */
{
  const fins = {};
  for (let jogo = 0; jogo < 150; jogo++) {
    let e = G.estadoInicial();
    for (let k = 0; k < 300 && !G.resultado(e); k++) {
      const lista = todas(e);
      const j = lista[Math.floor(Math.random() * lista.length)];
      e = jogar(e, j.de, j.para, j.promocao ? "q" : undefined);
      const reis = Object.values(G.pecas(e)).filter((p) => p.tipo === "k").length;
      assert.equal(reis, 2, "nenhum rei some");
    }
    assert.deepEqual(G.desserializar(G.serializar(e)), e);
    const r = G.resultado(e);
    fins[r?.tipo || "limite"] = (fins[r?.tipo || "limite"] || 0) + 1;
  }
  console.log("✔ 150 partidas aleatórias", JSON.stringify(fins));
}

/* ---------------------------------------------------------- bot */
{
  for (const nivel of ["facil", "medio", "dificil"]) {
    let e = G.estadoInicial();
    for (let k = 0; k < 12 && !G.resultado(e); k++) {
      const t = Date.now();
      const j = await G.jogadaBot(e, nivel);
      assert.ok(Date.now() - t < 2500, `bot ${nivel} rápido`);
      e = jogar(e, j.de, j.para, j.promocao);
    }
  }
  assert.deepEqual(await G.jogadaBot(pos({ f1: "wk", e4: "wc", e8: "bq", a10: "bk" }), "medio"), { de: "e4", para: "e8" }, "pega a dama");
  assert.deepEqual(await G.jogadaBot(pos({ f1: "wk", a9: "wr", b8: "wr", f10: "bk" }), "dificil"), { de: "b8", para: "b10" }, "acha o mate");
  const motor = new MotorPartida({ regrasId: "gigante", tempo: "livre" });
  assert.ok(motor.jogar({ de: "e2", para: "e4" }, "brancas").ok);
  assert.ok(motor.jogar({ de: "a9", para: "c7" }, "pretas").ok, "dragão salta pela diagonal");
  console.log("✔ bot nos 3 níveis e motor da partida");
}

/* ---------------------------------------------------------- online */
{
  const banco = {
    agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
    aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
  };
  const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  globalThis.location ??= { search: "" };
  const host = new HostSala({ banco, salaId: "GIGA01", meuId: "h", meuNome: "Host",
    config: { nome: "Gigante", variante: "gigante", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id: "a" });
  const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
  await ca.iniciar(); await espera();
  ch.sentar("brancas"); await espera();
  ca.sentar(); await espera();
  const est = (c) => G.desserializar(c.estado.partida.tabuleiro);
  let feitos = 0;
  for (let k = 0; k < 20 && !G.resultado(est(ch)); k++) {
    const e = est(ch);
    (G.vezDe(e) === "brancas" ? ch : ca).jogar(await G.jogadaBot(e, "facil")); await espera();
    feitos++;
    assert.equal(ch.estado.partida.lances.length, feitos, "o host aceitou o lance");
  }
  assert.deepEqual(est(ch), est(ca));
  await host.encerrar();
  console.log(`✔ online: ${feitos} lances pelo host, réplicas iguais`);
}

console.log("\nXadrez Gigante: tudo certo ✔");
process.exit(0);
