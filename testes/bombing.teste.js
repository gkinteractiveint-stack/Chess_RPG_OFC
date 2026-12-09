/**
 * Testes do Bombing:
 *   • tabuleiro gerado (simétrico, cantos livres, conectado, power-ups espelhados);
 *   • andar, soltar bomba, pavio, explosão em cruz, pilar/caixa, cadeia;
 *   • power-ups (fogo, bomba, chute, luva), morte súbita, empate duplo;
 *   • partidas aleatórias sem quebrar; bot nos 3 níveis; online pelo host.
 * Rodar: node testes/bombing.teste.js
 */
import assert from "node:assert/strict";
import { Bombing as B, estadoDeTeste, gerarTabuleiro, MORTE_INICIO, MORTE_PASSO, _interno as I } from "../js/regras/bombing.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

const i = I.indice;
const jogar = (e, jogada) => {
  const r = B.aplicar(e, jogada);
  assert.ok(!r.erro, `${JSON.stringify(jogada)}: ${r.erro}`);
  return r.estado;
};
/** Monta um tabuleiro: { pilares:[...], caixas:[...] }. */
function grade({ pilares = [], caixas = [] } = {}) {
  const g = new Array(81).fill(I.VAZIO);
  for (const c of pilares) g[i(c)] = I.PILAR;
  for (const c of caixas) g[i(c)] = I.CAIXA;
  return g;
}
const passar = (e) => jogar(e, { de: B.pecas(e) && I.nomeCasa(e.rei[e.vez]), para: I.nomeCasa(e.rei[e.vez]) });

/* ---------------------------------------------------------- geração */
{
  for (let k = 0; k < 200; k++) {
    const { g, oc } = gerarTabuleiro();
    for (let c = 0; c < 81; c++) assert.equal(g[c], g[80 - c], "simétrico girando 180°");
    for (const c of ["a1", "b1", "c1", "a2", "b2", "a3", "i9", "h9", "g9", "i8", "h8", "i7"]) assert.equal(g[i(c)], I.VAZIO, `canto livre ${c}`);
    const itens = Object.entries(oc);
    assert.equal(itens.length, 14, "7 power-ups de cada lado");
    for (const [c, t] of itens) { assert.equal(g[+c], I.CAIXA, "power-up escondido em caixa"); assert.equal(oc[80 - c], t, "espelhado"); }
  }
  const e = B.estadoInicial();
  assert.deepEqual(B.pecas(e), { a1: { cor: "brancas", tipo: "k" }, i9: { cor: "pretas", tipo: "k" } });
  assert.ok(!JSON.stringify(B.extras(e)).includes('"oc"'), "power-ups escondidos não vão para a tela");
  assert.equal(B.extras(e).itens.length, 0);
  console.log("✔ tabuleiro aleatório, simétrico e justo");
}

/* ---------------------------------------------------------- andar e soltar bomba */
{
  let e = estadoDeTeste({ rei: { w: i("e5"), b: i("i9") } });
  const l = B.jogadasLegais(e, "e5");
  assert.equal(l.filter((x) => !x.bomba).length, 9, "8 vizinhas + ficar");
  assert.equal(l.filter((x) => x.bomba).length, 9, "com bomba também");
  assert.deepEqual(B.jogadasLegais(e, "i9"), [], "não é a vez das pretas");
  e = jogar(e, { de: "e5", para: "f6", bomba: true });
  assert.equal(B.extras(e).bombas.length, 1);
  assert.deepEqual(B.extras(e).bombas[0], { id: 1, casa: "e5", cor: "brancas", t: 3, fogo: 2 });
  // Capacidade 1: não solta a segunda
  e = passar(e);
  assert.equal(B.jogadasLegais(e, "f6").filter((x) => x.bomba).length, 0, "só 1 bomba de cada vez");
  // Não dá para pisar na bomba
  assert.ok(!B.jogadasLegais(e, "f6").some((x) => x.para === "e5"));
  e = passar(e); // t=1
  assert.equal(B.extras(e).bombas[0].t, 1);
  e = passar(e); // explode
  assert.equal(B.extras(e).bombas.length, 0);
  assert.deepEqual(B.extras(e).fx.fogo.sort(), ["c5", "d5", "e3", "e4", "e5", "e6", "e7", "f5", "g5"].sort());
  assert.equal(B.resultado(e), null, "f6 está fora da cruz");
  assert.ok(B.historico(e).at(-1).endsWith("💥"));
  console.log("✔ andar, soltar bomba, pavio de 3 e explosão em cruz");
}

/* ---------------------------------------------------------- paredes, caixas, cadeia, morte */
{
  // Pilar segura o fogo, caixa quebra e solta o power-up escondido
  let e = estadoDeTeste({
    g: grade({ pilares: ["e6"], caixas: ["f5"] }), oc: { [i("f5")]: "fogo" },
    rei: { w: i("a1"), b: i("e7") }, bb: [{ i: i("e5"), t: 1 }],
  });
  e = passar(e);
  const fx = B.extras(e).fx;
  assert.ok(!fx.fogo.includes("e7"), "o pilar protege o Rei preto");
  assert.deepEqual(fx.caixas, ["f5"]);
  assert.ok(!fx.fogo.includes("g5"), "fogo para na caixa");
  assert.deepEqual(B.extras(e).itens, [{ casa: "f5", tipo: "fogo" }]);
  assert.equal(B.extras(e).caixas.length, 0);
  assert.equal(B.resultado(e), null);

  // Reação em cadeia: a bomba de pavio longo explode junto
  e = estadoDeTeste({ rei: { w: i("a1"), b: i("i9") }, bb: [{ i: i("c3"), t: 1 }, { i: i("e3"), t: 3, d: "b" }] });
  e = passar(e);
  assert.equal(B.extras(e).bombas.length, 0, "as duas explodiram");
  assert.ok(B.extras(e).fx.fogo.includes("g3"), "o fogo da segunda também saiu");

  // Rei no fogo perde
  e = estadoDeTeste({ rei: { w: i("a1"), b: i("e4") }, bb: [{ i: i("e5"), t: 1 }] });
  e = passar(e);
  assert.deepEqual(B.resultado(e), { tipo: "explodido", vencedor: "brancas" });
  assert.deepEqual(Object.keys(B.pecas(e)), ["a1"]);
  assert.ok(B.historico(e).at(-1).endsWith("#"));
  assert.deepEqual(B.jogadasLegais(e, "a1"), [], "acabou");

  // Os dois no fogo: empate
  e = estadoDeTeste({ rei: { w: i("c5"), b: i("e3") }, bb: [{ i: i("e5"), t: 1 }] });
  e = jogar(e, { de: "c5", para: "d5" });
  assert.deepEqual(B.resultado(e), { tipo: "explosaoDupla", vencedor: null });
  console.log("✔ pilares, caixas, power-up escondido, cadeia, vitória e empate");
}

/* ---------------------------------------------------------- power-ups */
{
  // Pegar fogo e bomba
  let e = estadoDeTeste({ rei: { w: i("a1"), b: i("i9") }, it: { [i("b2")]: "fogo", [i("c3")]: "bomba" } });
  e = jogar(e, { de: "a1", para: "b2" });
  e = passar(e);
  e = jogar(e, { de: "b2", para: "c3", bomba: true });
  const p = B.extras(e).poderes.brancas;
  assert.deepEqual([p.fogo, p.bombas, p.ativas], [3, 2, 1]);
  assert.equal(B.extras(e).bombas[0].fogo, 3, "bomba sai com o fogo novo");
  e = passar(e);
  assert.equal(B.jogadasLegais(e, "c3").filter((x) => x.bomba).length, 8, "agora cabe a segunda bomba (b2 tem bomba)");

  // Chute: empurra a bomba até bater
  e = estadoDeTeste({ g: grade({ pilares: ["g5"] }), rei: { w: i("c5"), b: i("i9") }, pw: { w: { k: true } }, bb: [{ i: i("d5"), t: 3, d: "b" }] });
  const chute = B.jogadasLegais(e, "c5").find((x) => x.para === "d5" && !x.bomba);
  assert.equal(chute.tipo, "chute");
  e = jogar(e, chute.jogada);
  assert.equal(B.extras(e).bombas[0].casa, "f5", "parou antes do pilar");
  assert.deepEqual(Object.keys(B.pecas(e)).sort(), ["d5", "i9"]);
  // Sem chute ou na diagonal: não pode
  const semChute = estadoDeTeste({ rei: { w: i("c5"), b: i("i9") }, bb: [{ i: i("d5"), t: 3 }, { i: i("d6"), t: 3 }] });
  assert.ok(!B.jogadasLegais(semChute, "c5").some((x) => x.para === "d5" || x.para === "d6"));
  const diag = estadoDeTeste({ rei: { w: i("c5"), b: i("i9") }, pw: { w: { k: true } }, bb: [{ i: i("d6"), t: 3 }] });
  assert.ok(!B.jogadasLegais(diag, "c5").some((x) => x.para === "d6"));

  // Luva: arremessa a bomba do inimigo 3 casas por cima da caixa
  e = estadoDeTeste({ g: grade({ caixas: ["e5", "f5"] }), rei: { w: i("c5"), b: i("i9") }, pw: { w: { l: true } }, bb: [{ i: i("d5"), t: 2, d: "b" }] });
  const arr = B.jogadasLegais(e, "c5").find((x) => x.tipo === "arremesso");
  assert.deepEqual(arr.jogada, { de: "c5", para: "g5", arremesso: "d5" });
  const r = B.aplicar(e, arr.jogada);
  assert.equal(r.lance.de, "d5");
  assert.equal(B.extras(r.estado).bombas[0].casa, "g5");
  assert.equal(B.extras(r.estado).bombas[0].t, 1, "o pavio continua correndo");
  assert.ok(B.historico(r.estado).at(-1).startsWith("🧤"));
  // Jogada forjada é recusada
  assert.ok(B.aplicar(e, { de: "c5", para: "h5", arremesso: "d5" }).erro);
  assert.ok(B.aplicar(e, { de: "c5", para: "c7" }).erro);
  assert.ok(B.aplicar(e, { de: "i9", para: "h9" }).erro);
  console.log("✔ power-ups: fogo, bomba, chute e luva");
}

/* ---------------------------------------------------------- morte súbita */
{
  let e = estadoDeTeste({ rei: { w: i("a1"), b: i("e5") }, ply: MORTE_INICIO - 1 });
  assert.equal(B.extras(e).morte.em, 1);
  assert.equal(B.extras(e).morte.anel.length, 32, "borda do 9×9 avisada");
  e = passar(e);
  assert.deepEqual(B.resultado(e), { tipo: "esmagado", vencedor: "pretas" });
  e = estadoDeTeste({ rei: { w: i("b2"), b: i("e5") }, ply: MORTE_INICIO - 1 });
  e = passar(e);
  assert.equal(B.resultado(e), null);
  assert.equal(B.extras(e).pilares.length, 32);
  assert.equal(B.extras(e).morte.em, MORTE_PASSO);
  console.log("✔ morte súbita fecha o tabuleiro de fora para dentro");
}

/* ---------------------------------------------------------- partidas aleatórias, sempre terminam */
{
  let fins = {};
  for (let k = 0; k < 150; k++) {
    let e = B.estadoInicial();
    let n = 0;
    while (!B.resultado(e)) {
      const casa = I.nomeCasa(e.rei[e.vez]);
      const l = B.jogadasLegais(e, casa);
      assert.ok(l.length > 0, "sempre dá para ficar parado");
      const j = l[Math.floor(Math.random() * l.length)];
      e = jogar(e, j.jogada);
      e = B.desserializar(B.serializar(e));
      assert.ok(++n < 200, "a morte súbita garante o fim");
    }
    fins[B.resultado(e).tipo] = (fins[B.resultado(e).tipo] || 0) + 1;
  }
  console.log("✔ 150 partidas ao acaso terminam:", JSON.stringify(fins));
}

/* ---------------------------------------------------------- bot */
{
  // O bot não fica parado na cruz da própria bomba prestes a explodir
  const e = estadoDeTeste({ rei: { w: i("e5"), b: i("i9") }, bb: [{ i: i("e5"), t: 1 }] });
  for (const nivel of ["facil", "medio", "dificil"]) {
    const j = await B.jogadaBot(e, nivel);
    const r = jogar(e, j);
    assert.equal(B.resultado(r), null, `${nivel}: fugiu`);
  }
  // Bot contra bot: termina, e o difícil ganha do fácil na maioria
  let dificil = 0, jogos = 6;
  for (let k = 0; k < jogos; k++) {
    const motor = new MotorPartida({ regrasId: "bombing", tempo: "livre" });
    const nivel = { brancas: k % 2 ? "facil" : "dificil", pretas: k % 2 ? "dificil" : "facil" };
    let t0 = Date.now(), maior = 0;
    while (!motor.resultado) {
      const a = Date.now();
      const j = await B.jogadaBot(motor.estado, nivel[motor.vezDe]);
      maior = Math.max(maior, Date.now() - a);
      assert.ok(motor.jogar(j, motor.vezDe).ok);
    }
    assert.ok(maior < 1500, `bot rápido (${maior} ms)`);
    if (motor.resultado.vencedor && nivel[motor.resultado.vencedor] === "dificil") dificil++;
    void t0;
  }
  console.log(`✔ bot: foge das bombas; difícil venceu ${dificil}/${jogos} contra o fácil`);
  assert.ok(dificil >= 3, "o difícil precisa ganhar a maioria");
}

/* ---------------------------------------------------------- online */
{
  const banco = {
    agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
    aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
  };
  const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  globalThis.location ??= { search: "" };
  const host = new HostSala({ banco, salaId: "BOMB01", meuId: "h", meuNome: "Host",
    config: { nome: "Bombing", variante: "bombing", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id: "a" });
  const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
  await ca.iniciar(); await espera();
  ch.sentar("brancas"); await espera();
  ca.sentar(); await espera();
  const est = (c) => B.desserializar(c.estado.partida.tabuleiro);
  let feitos = 0;
  for (let k = 0; k < 20 && !B.resultado(est(ch)); k++) {
    const e = est(ch);
    (B.vezDe(e) === "brancas" ? ch : ca).jogar(await B.jogadaBot(e, "medio")); await espera();
    feitos++;
    assert.equal(ch.estado.partida.lances.length, feitos, "o host aceitou o lance (com bomba/arremesso)");
  }
  assert.deepEqual(est(ch), est(ca));
  await host.encerrar();
  console.log(`✔ online: ${feitos} lances pelo host, réplicas iguais`);
}

console.log("\nBombing: tudo certo ✔");
process.exit(0);
