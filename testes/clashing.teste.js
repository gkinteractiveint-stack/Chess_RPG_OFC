/**
 * Testes do Clashing:
 *   • estado inicial (Reis, 3 cartas com ≥2 peças, energia);
 *   • plano: energia, área de invocação, alvos, cartas repetidas, jogada forjada;
 *   • rodada simultânea: as brancas confirmam, as pretas confirmam, tudo resolve;
 *   • poderes (Peão vira Dama, Cavalo age na hora, Bispo abençoa, Torre blindada,
 *     Dama age 2×), feitiços (Escudo, Muralha, Raio, Cura);
 *   • golpe no Rei (peça some), vitória, empate duplo, limite de rodadas;
 *   • partidas aleatórias e bot × bot; online pelo host.
 * Rodar: node testes/clashing.teste.js
 */
import assert from "node:assert/strict";
import { Clashing as C, estadoDeTeste, LIMITE_RODADAS, _interno as I } from "../js/regras/clashing.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

const jogar = (e, cartas = []) => {
  const r = C.aplicar(e, { cartas });
  assert.ok(!r.erro, `${JSON.stringify(cartas)}: ${r.erro}`);
  return r;
};
/** Uma rodada inteira: plano das brancas e das pretas. */
const rodada = (e, w = [], b = []) => jogar(jogar(e, w).estado, b);
const tipos = (e) => Object.fromEntries(Object.entries(C.pecas(e)).map(([c, p]) => [c, (p.cor === "brancas" ? "w" : "b") + p.tipo]));

/* ---------------------------------------------------------- início */
for (let k = 0; k < 100; k++) {
  const e = C.estadoInicial();
  const x = C.extras(e);
  assert.deepEqual(tipos(e), { e1: "wk", e8: "bk" });
  for (const cor of ["brancas", "pretas"]) {
    assert.equal(x.mao[cor].length, 3);
    assert.ok(x.mao[cor].filter((c) => "pnbrq".includes(c) && c.length === 1).length >= 2, "mão inicial com 2 peças");
    assert.equal(x.energia[cor], 3);
    assert.equal(x.vida[cor], 3);
  }
  assert.equal(C.vezDe(e), "brancas");
  assert.deepEqual(C.jogadasLegais(e, "e1"), []);
}
console.log("✔ início: só os Reis, 3 cartas (≥2 peças), 3 de energia, 3 de vida");

/* ---------------------------------------------------------- plano */
{
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", d5: "bn" }, mao: { w: ["p", "n", "q", "raio", "escudo", "cura"], b: ["p"] }, en: { w: 4 } });
  const erro = (cartas, re) => { const r = C.aplicar(e, { cartas }); assert.ok(r.erro && re.test(r.erro), `${JSON.stringify(cartas)} → ${r.erro}`); };
  erro([{ i: 2, casa: "d2" }], /Energia/);              // Dama custa 6
  erro([{ i: 0, casa: "d4" }], /3 primeiras/);           // fora da área
  erro([{ i: 0, casa: "e1" }], /ocupada/);               // em cima do Rei
  erro([{ i: 0, casa: "d2" }, { i: 1, casa: "d2" }], /ocupada/);
  erro([{ i: 0, casa: "d2" }, { i: 0, casa: "c2" }], /inválida/);
  erro([{ i: 9, casa: "d2" }], /inválida/);
  erro([{ i: 3, casa: "e8" }], /raio/i);                 // raio no Rei, não
  erro([{ i: 4, casa: "d5" }], /escudo/i);               // escudo em peça inimiga, não
  erro([{ i: 0, casa: "z9" }], /Casa/);
  assert.ok(C.aplicar(e, { cartas: "x" }).erro);
  assert.ok(!C.aplicar(e, { cartas: [{ i: 0, casa: "d2" }, { i: 1, casa: "g1" }] }).erro);
  assert.ok(!C.aplicar(e, {}).erro, "sem cartas = só Pronto");
  // pretas invocam só nas fileiras 6-8
  const p = jogar(e).estado;
  assert.ok(C.aplicar(p, { cartas: [{ i: 0, casa: "a3" }] }).erro);
  assert.ok(!C.aplicar(p, { cartas: [{ i: 0, casa: "a6" }] }).erro);
}
console.log("✔ plano: energia, área de invocação, alvos e cartas repetidas validados");

/* ---------------------------------------------------------- rodada simultânea */
{
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk" }, mao: { w: ["p", "r"], b: ["p", "b"] }, en: { w: 5, b: 5 } });
  const r1 = jogar(e, [{ i: 0, casa: "a2" }, { i: 1, casa: "h1" }]);
  assert.equal(r1.lance.san, "⏳");
  assert.ok(!r1.lance.rodada);
  assert.deepEqual(tipos(r1.estado), { e1: "wk", e8: "bk" }, "o plano das brancas fica secreto até as pretas confirmarem");
  assert.equal(C.vezDe(r1.estado), "pretas");
  assert.equal(C.extras(r1.estado).pronto.brancas, true);
  const r2 = jogar(r1.estado, [{ i: 0, casa: "h7" }, { i: 1, casa: "c8" }]);
  assert.equal(r2.lance.rodada, 1);
  const f = r2.estado;
  const t = tipos(f);
  // invocadas nesta rodada não agem (ficam onde entraram)
  assert.equal(t.a2, "wp"); assert.equal(t.h1, "wr"); assert.equal(t.h7, "bp"); assert.equal(t.c8, "bb");
  const x = C.extras(f);
  assert.equal(x.rodada, 2);
  assert.equal(C.vezDe(f), "brancas");
  assert.deepEqual(x.energia, { brancas: 5 - 5 + 2, pretas: 5 - 4 + 2 });
  assert.equal(x.mao.brancas.length, 1, "comprou 1 carta");
  assert.ok(x.escudos.includes("h1"), "Torre entra blindada");
  assert.equal(C.historico(f)[0], "♙a2 ♖h1");
  assert.equal(C.historico(f)[1], "♙h7 ♗c8");
  assert.ok(x.anterior.passos.filter((p) => p.tipo === "invocar").length === 4);
  // próxima rodada: agora elas andam
  const g = rodada(f).estado;
  const tg = tipos(g);
  assert.equal(tg.a3, "wp", "peão anda 1 para a frente");
  assert.equal(tg.h7, undefined, "o peão preto saiu de h7 (e a Torre ainda o pegou em h6)");
}
console.log("✔ rodada: brancas e pretas confirmam em segredo, invocadas só agem na rodada seguinte");

/* ---------------------------------------------------------- poderes */
{
  // Cavalo age já na rodada em que entra (e golpeia o Rei se alcançar)
  const e = estadoDeTeste({ pecas: { e1: "wk", e3: "bk" }, mao: { w: ["n"], b: [] }, en: { w: 3 } });
  const f = rodada(e, [{ i: 0, casa: "d1" }]).estado; // d1 → e3 é salto de cavalo
  assert.equal(C.extras(f).vida.pretas, 2, "Cavalo golpeou na hora");
  assert.equal(tipos(f).d1, undefined, "e sumiu depois do golpe");
  assert.equal(tipos(f).e3, "bk");
}
{
  // Peão vira Dama na última fileira
  const e = estadoDeTeste({ pecas: { a1: "wk", h8: "bk", c7: "wp" } });
  const f = rodada(e).estado;
  assert.equal(tipos(f).c8, "wq");
  assert.ok(C.extras(f).anterior.passos.some((p) => p.tipo === "promover"));
}
{
  // Bispo abençoa as vizinhas
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", c2: "wp", d1: "wn", h3: "wp" }, mao: { w: ["b"] } });
  const f = rodada(e, [{ i: 0, casa: "d2" }]).estado;
  const esc = C.extras(f).anterior.passos.find((p) => p.tipo === "invocar").escudos; // logo ao entrar
  assert.ok(esc.includes("d1") && esc.includes("c2") && !esc.includes("h3"), JSON.stringify(esc));
  assert.ok(!esc.includes("d2"), "o próprio Bispo não ganha escudo");
}
{
  // Dama age 2 vezes: anda e golpeia na mesma rodada
  const e = estadoDeTeste({ pecas: { a1: "wk", h8: "bk", a5: "wq" } });
  const f = rodada(e).estado;
  assert.equal(C.extras(f).vida.pretas, 2, "a Dama chegou e golpeou");
}
console.log("✔ poderes: Cavalo age na hora, Peão vira Dama, Bispo abençoa, Torre blindada, Dama 2×");

/* ---------------------------------------------------------- feitiços e escudo */
{
  // Raio destrói; com escudo, só quebra o escudo
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", c6: "br", f6: "bn" }, escudos: ["c6"], mao: { w: ["raio", "raio"] }, en: { w: 6 } });
  const f = rodada(e, [{ i: 0, casa: "c6" }, { i: 1, casa: "f6" }]).estado;
  const t = tipos(f);
  assert.equal(t.f6, undefined, "Cavalo destruído");
  assert.ok(Object.values(t).includes("br"), "Torre sobreviveu (escudo)");
  assert.ok(!C.extras(f).escudos.length);
}
{
  // Escudo antes do Raio na mesma rodada
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", a3: "wr" }, mao: { w: ["escudo"], b: ["raio"] }, en: { w: 1, b: 3 } });
  const f = rodada(e, [{ i: 0, casa: "a3" }], [{ i: 0, casa: "a3" }]).estado;
  assert.ok(Object.values(tipos(f)).includes("wr"), "o escudo segurou o raio");
}
{
  // Cura (não passa de 3)
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk" }, mao: { w: ["cura"], b: ["cura"] }, en: { w: 4, b: 4 }, hp: { w: 1 } });
  const f = rodada(e, [{ i: 0 }], [{ i: 0 }]).estado;
  assert.deepEqual(C.extras(f).vida, { brancas: 2, pretas: 3 });
}
{
  // Escudo segura uma captura: o atacante fica onde estava
  const e = estadoDeTeste({ pecas: { a1: "wk", h8: "bk", d4: "wr", d6: "bp" }, escudos: ["d6"] });
  const f = rodada(e).estado;
  const x = C.extras(f);
  assert.ok(x.anterior.passos.some((p) => p.tipo === "bloqueio"), "bateu no escudo");
  assert.ok(!x.escudos.includes("d6"));
}
{
  // Muralha bloqueia e some depois de 3 rodadas
  const m = estadoDeTeste({ pecas: { a1: "wk", h8: "bk", e6: "br" }, muralhas: ["e3"] });
  const ds = I.destinos(m, I.indice("e6")).map((d) => I.nomeCasa(d.para));
  assert.ok(ds.includes("e4") && !ds.includes("e3") && !ds.includes("e2"), "a muralha corta a linha da Torre");
  const e = estadoDeTeste({ pecas: { a1: "wk", h8: "bk" }, mao: { w: ["muralha"] }, en: { w: 2 } });
  let f = rodada(e, [{ i: 0, casa: "e2" }]).estado;
  assert.deepEqual(C.extras(f).muralhas, [{ casa: "e2", resta: 2 }]);
  assert.ok(C.aplicar(f, { cartas: [] }) && !C.extras(f).livres.brancas.includes("e2"), "ninguém invoca em cima da muralha");
  f = rodada(f).estado;
  assert.deepEqual(C.extras(f).muralhas, [{ casa: "e2", resta: 1 }]);
  f = rodada(f).estado;
  assert.equal(C.extras(f).muralhas.length, 0, "a muralha caiu");
}
console.log("✔ feitiços: Raio, Escudo (segura raio e captura), Cura (máx. 3) e Muralha (3 rodadas)");

/* ---------------------------------------------------------- comportamento das peças */
{
  // Prioridade: golpear o Rei > capturar
  const e = estadoDeTeste({ pecas: { a1: "wk", e8: "bk", e4: "wr", e6: "bq" } });
  const s = I.clonar(e);
  I.agir(s, I.indice("e4"), null);
  assert.equal(s.tab[I.indice("e6")]?.c, "w", "Torre captura a Dama que bloqueia o caminho do Rei");
  const e2 = estadoDeTeste({ pecas: { a1: "wk", e8: "bk", e4: "wr", a4: "bq" } });
  const s2 = I.clonar(e2);
  I.agir(s2, I.indice("e4"), null);
  assert.equal(s2.hp.b, 2, "com o Rei na linha, golpeia em vez de capturar a Dama");
}
{
  // Defesa: captura quem ameaça o próprio Rei
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", c3: "bn", b2: "wp", a8: "br" } });
  const s = I.clonar(e);
  I.agir(s, I.indice("b2"), null);
  assert.equal(s.tab[I.indice("c3")]?.c, "w", "peão captura o Cavalo que ameaçava o Rei");
}
console.log("✔ peças: golpe no Rei primeiro, defendem o próprio Rei");

/* ---------------------------------------------------------- ordem de ação */
{
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", a2: "wp", d3: "wq", h7: "bp", c6: "bn" } });
  // brancas começam na rodada ímpar; de cada lado, quem está mais perto do Rei inimigo; a Dama age 2×
  assert.deepEqual(C.extras(e).ordem, [
    { casa: "d3", cor: "brancas", n: [1, 5] },
    { casa: "c6", cor: "pretas", n: [2] },
    { casa: "a2", cor: "brancas", n: [3] },
    { casa: "h7", cor: "pretas", n: [4] },
  ]);
  const f = rodada(e).estado;
  const ps = C.extras(f).anterior.passos;
  assert.equal(ps[0].tipo, "ordem");
  assert.deepEqual(ps[0].fila.map((o) => o.n), [[1, 5], [2], [3], [4]]);
  // a cada passo some o número de quem acabou de agir
  assert.ok(!ps[1].fila.some((o) => o.n.includes(1)));
  assert.deepEqual(ps.at(-1).fila, []);
  // na rodada par as pretas começam
  const par = estadoDeTeste({ pecas: { e1: "wk", e8: "bk", a2: "wp", h7: "bp" }, r: 2 });
  assert.equal(C.extras(par).ordem[0].cor, "pretas");
  // os passos guardam o tipo certo (não o tipo da peça)
  const g = rodada(estadoDeTeste({ pecas: { a1: "wk", h8: "bk", h4: "wr", c3: "bp", b2: "wp" } })).estado;
  const tiposPasso = C.extras(g).anterior.passos.map((p) => p.tipo);
  assert.ok(tiposPasso.includes("golpe"), JSON.stringify(tiposPasso));
  assert.ok(tiposPasso.includes("captura"), JSON.stringify(tiposPasso));
  assert.ok(C.historico(g).at(-1).includes("👑"), "o golpe aparece no histórico");
  // fora da partida local (dois no mesmo aparelho)
  assert.deepEqual(C.info.modos, ["bot", "online"]);
}
console.log("✔ ordem de ação: números alternando os lados, a Dama com 2, contagem passo a passo");

/* ---------------------------------------------------------- fim */
{
  const e = estadoDeTeste({ pecas: { a1: "wk", h8: "bk", h4: "wr" }, hp: { b: 1 } });
  const r = rodada(e);
  assert.deepEqual(C.resultado(r.estado), { tipo: "reiDerrubado", vencedor: "brancas" });
  assert.ok(C.aplicar(r.estado, { cartas: [] }).erro);
  // os dois caem juntos
  const d = estadoDeTeste({ pecas: { a1: "wk", h8: "bk", h4: "wr", a5: "br" }, hp: { w: 1, b: 1 } });
  assert.deepEqual(C.resultado(rodada(d).estado), { tipo: "clashDuplo", vencedor: null });
  // limite de rodadas: mais vida vence
  const l = estadoDeTeste({ pecas: { a1: "wk", h8: "bk" }, hp: { w: 2 }, r: LIMITE_RODADAS });
  assert.deepEqual(C.resultado(rodada(l).estado), { tipo: "limiteRodadas", vencedor: "pretas" });
}
console.log("✔ fim: rei derrubado, queda dupla e limite de rodadas");

{
  // Simultâneo: qualquer um confirma primeiro; com os dois prontos, a rodada acontece.
  const m = new MotorPartida({ regrasId: "clashing", tempo: "10+0" });
  assert.ok(m.podeJogar("brancas") && m.podeJogar("pretas"), "os dois podem planejar já");
  const t0 = 1_000_000;
  let r = m.jogar({ cartas: [] }, "pretas", t0);
  assert.ok(r.ok, r.erro);
  assert.ok(!m.podeJogar("pretas") && m.podeJogar("brancas"));
  assert.equal(m.vezDe, "brancas", "falta quem ainda não confirmou");
  assert.ok(!m.jogar({ cartas: [] }, "pretas", t0 + 10).ok, "não confirma duas vezes");
  const rod = m.estado.r;
  r = m.jogar({ cartas: [] }, "brancas", t0 + 2000);
  assert.ok(r.ok, r.erro);
  assert.equal(m.estado.r, rod + 1, "dois prontos → a rodada se resolve");
  assert.ok(m.podeJogar("brancas") && m.podeJogar("pretas"));
  // relógio: na rodada nova os dois correm juntos
  assert.equal(m.relogio.ambos, true);
  const antes = { b: m.relogio.brancas, p: m.relogio.pretas };
  r = m.jogar({ cartas: [] }, "brancas", t0 + 5000);
  assert.equal(m.relogio.brancas, antes.b - 3000, "brancas gastaram 3 s");
  assert.equal(m.relogio.pretas, antes.p - 3000, "pretas também estavam pensando");
  assert.equal(m.relogio.ambos, false);
  assert.equal(m.relogio.vezDe, "pretas");
  // o bot planeja pela cor pedida, mesmo sem ser a "vez"
  const m2 = new MotorPartida({ regrasId: "clashing", tempo: "livre" });
  const j = await C.jogadaBot(m2.estado, "facil", "pretas");
  assert.ok(m2.jogar(j, "pretas").ok);
  console.log("✔ simultâneo: qualquer um confirma primeiro, dois prontos → rodada, relógios juntos");
}

/* ---------------------------------------------------------- partidas aleatórias */
{
  let n = 0;
  for (let k = 0; k < 60; k++) {
    const m = new MotorPartida({ regrasId: "clashing", tempo: "livre" });
    while (!m.resultado) {
      const cor = m.vezDe;
      const est = m.estado;
      const v = I.DE_COR[cor];
      const plano = I.planoAleatorio(est, v, Math.random());
      const r = m.jogar({ cartas: plano }, cor);
      assert.ok(r.ok, r.erro);
      // serializar/desserializar dá o mesmo estado
      assert.equal(C.serializar(C.desserializar(C.serializar(m.estado))), C.serializar(m.estado));
      n++;
      assert.ok(n < 60 * 2 * (LIMITE_RODADAS + 1));
    }
  }
  console.log(`✔ 60 partidas aleatórias até o fim (${n} planos)`);
}

/* ---------------------------------------------------------- bot */
{
  const partida = async (nw, nb) => {
    let s = C.estadoInicial();
    let pior = 0;
    while (!C.resultado(s)) {
      const t0 = Date.now();
      const j = await C.jogadaBot(s, C.vezDe(s) === "brancas" ? nw : nb);
      pior = Math.max(pior, Date.now() - t0);
      const r = C.aplicar(s, j);
      assert.ok(!r.erro, r.erro);
      s = r.estado;
    }
    return { fim: C.resultado(s), pior };
  };
  let dif = 0, pior = 0;
  for (let k = 0; k < 6; k++) {
    const brancas = k % 2 === 0;
    const r = await partida(brancas ? "dificil" : "facil", brancas ? "facil" : "dificil");
    if (r.fim.vencedor === (brancas ? "brancas" : "pretas")) dif++;
    pior = Math.max(pior, r.pior);
  }
  assert.ok(dif >= 4, `Difícil venceu só ${dif}/6 contra o Fácil`);
  assert.ok(pior < 1500, `bot lento: ${pior}ms`);
  // o bot não espia o plano das brancas
  const e = estadoDeTeste({ pecas: { e1: "wk", e8: "bk" }, mao: { w: ["q"], b: ["p", "n"] }, en: { w: 6, b: 4 } });
  const w = jogar(e, [{ i: 0, casa: "e3" }]).estado;
  const j = await C.jogadaBot(w, "dificil");
  assert.ok(!C.aplicar(w, j).erro);
  console.log(`✔ bot: Difícil venceu ${dif}/6 contra o Fácil (pior lance ${pior}ms)`);
}

/* ---------------------------------------------------------- online */
{
  const banco = {
    agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
    aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
  };
  const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  globalThis.location ??= { search: "" };
  const host = new HostSala({ banco, salaId: "CLASH1", meuId: "h", meuNome: "Host",
    config: { nome: "Clashing", variante: "clashing", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id: "a" });
  const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
  await ca.iniciar(); await espera();
  ch.sentar("brancas"); await espera();
  ca.sentar(); await espera();
  const est = (c) => C.desserializar(c.estado.partida.tabuleiro);
  let feitos = 0;
  for (let k = 0; k < 20 && !C.resultado(est(ch)); k++) {
    const e = est(ch);
    (C.vezDe(e) === "brancas" ? ch : ca).jogar(await C.jogadaBot(e, "medio")); await espera();
    feitos++;
    assert.equal(ch.estado.partida.lances.length, feitos, "o host aceitou o plano");
  }
  assert.deepEqual(est(ch), est(ca));
  // plano forjado (a mesma carta duas vezes) é recusado pelo host
  if (!C.resultado(est(ch))) {
    const e = est(ch);
    (C.vezDe(e) === "brancas" ? ch : ca).jogar({ cartas: [{ i: 0, casa: "a5" }, { i: 0, casa: "a5" }] }); await espera();
    assert.equal(ch.estado.partida.lances.length, feitos, "host recusou o plano forjado");
  }
  await host.encerrar();
  console.log(`✔ online: ${feitos} planos pelo host, réplicas iguais, plano forjado recusado`);
}

console.log("\nClashing: tudo certo ✔");
process.exit(0);
