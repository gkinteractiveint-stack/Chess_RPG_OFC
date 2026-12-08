/**
 * Testes do Super Aleatório:
 *   • sem cartas, é xadrez clássico de verdade (perft da posição inicial e da "Kiwipete");
 *   • cada carta de regra faz o que diz;
 *   • centenas de partidas aleatórias: as cartas saem a cada 6–10 lances, todas
 *     aparecem, nenhuma quebra o jogo e quem joga nunca fica com o rei capturável.
 * Rodar: node testes/aleatorio.teste.js
 */
import assert from "node:assert/strict";
import { Aleatorio as A } from "../js/regras/aleatorio.js";
import { CARTAS } from "../js/regras/aleatorioCartas.js";
import { MotorPartida } from "../js/jogo/motorPartida.js";
import { HostSala } from "../js/sala/hostSala.js";
import { ClienteSala } from "../js/sala/clienteSala.js";
import { criarParLocal } from "../js/rede/transporte.js";

const COL = "abcdefgh";
const casa = (i) => `${COL[i & 7]}${(i >> 3) + 1}`;

/** Estado a partir de um FEN (sem cartas: a próxima nunca chega). */
function deFen(fen, extra = {}) {
  const [pos, vez, roque, ep] = fen.split(" ");
  const tab = Array(64).fill(null);
  pos.split("/").forEach((linha, k) => {
    let c = 0;
    for (const ch of linha) {
      if (/\d/.test(ch)) { c += +ch; continue; }
      tab[(7 - k) * 8 + c] = (ch === ch.toUpperCase() ? "w" : "b") + ch.toLowerCase();
      c++;
    }
  });
  return Object.freeze({
    ...A.estadoInicial(), tab, vez, roque: roque === "-" ? "" : roque,
    ep: ep && ep !== "-" ? COL.indexOf(ep[0]) + (+ep[1] - 1) * 8 : null, prox: 1e9, ...extra,
  });
}

const todas = (est) => Object.keys(A.pecas(est)).flatMap((c) => A.jogadasLegais(est, c));
function perft(est, prof) {
  if (prof === 0) return 1;
  let n = 0;
  for (const j of todas(est)) {
    const opcoes = j.promocao ? j.opcoesPromocao : [undefined];
    for (const p of opcoes) n += perft(A.aplicar(est, { de: j.de, para: j.para, promocao: p }).estado, prof - 1);
  }
  return n;
}

/* ---------------------------------------------------------- clássico puro */
const ini = deFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -");
assert.equal(perft(ini, 1), 20);
assert.equal(perft(ini, 2), 400);
assert.equal(perft(ini, 3), 8902);
const kiwi = deFen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -");
assert.equal(perft(kiwi, 1), 48, "Kiwipete 1 (roque, en passant, cravadas)");
assert.equal(perft(kiwi, 2), 2039, "Kiwipete 2");
const pos3 = deFen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -");
assert.equal(perft(pos3, 3), 2812, "posição 3 (en passant com cravada horizontal)");
console.log("✔ sem cartas é xadrez clássico (perft confere)");

// mate do pastor
let e = A.estadoInicial();
e = Object.freeze({ ...e, prox: 1e9 });
for (const [de, para] of [["e2", "e4"], ["e7", "e5"], ["f1", "c4"], ["b8", "c6"], ["d1", "h5"], ["g8", "f6"], ["h5", "f7"]]) {
  const r = A.aplicar(e, { de, para });
  assert.ok(!r.erro, `${de}${para}: ${r.erro}`);
  e = r.estado;
}
assert.deepEqual(A.resultado(e), { tipo: "xequeMate", vencedor: "brancas" });
assert.equal(A.historico(e).at(-1), "Qxf7#");
console.log("✔ mate do pastor");

/* ---------------------------------------------------------- cartas de regra */
const com = (fen, id, extra = {}) => deFen(fen, { ativa: { id, ...extra, ate: 99 } });
const destinos = (est, c) => A.jogadasLegais(est, c).map((j) => j.para).sort();

// Mundo Invertido: peão anda para trás
assert.deepEqual(destinos(com("4k3/8/8/8/4P3/8/8/4K3 w - -", "inverso"), "e4"), ["e3"]);
// Contra-Captura: quem captura morre
let r = A.aplicar(com("4k3/8/8/3p4/4P3/8/8/4K3 w - -", "contra"), { de: "e4", para: "d5" });
assert.ok(!A.pecas(r.estado).e4 && A.pecas(r.estado).d5.cor === "pretas" && r.lance.semDeslize);
// Imortalidade das pretas: não dá para capturar o peão
assert.ok(!destinos(com("4k3/8/8/3p4/4P3/8/8/4K3 w - -", "imortal", { lado: "b" }), "e4").includes("d5"));
// Trégua: sem captura; e o rei atacado não está em xeque
assert.ok(!destinos(com("4k3/8/8/3p4/4P3/8/8/4K3 w - -", "paz"), "e4").includes("d5"));
assert.equal(A.casaEmXeque(com("4k3/8/8/8/8/8/8/R3K2r w - -", "paz")), null);
// Sede de Sangue: tem captura → só captura
assert.deepEqual(todas(com("4k3/8/8/3p4/4P3/8/8/4K3 w - -", "sede")).map((j) => j.para), ["d5"]);
// Cavalaria: torre pula como cavalo
assert.ok(destinos(com("4k3/8/8/8/8/8/8/R3K3 w - -", "cavalaria"), "a1").includes("b3"));
// Peões Turbo: 2 casas fora da fileira inicial
assert.ok(destinos(com("4k3/8/8/8/4P3/8/8/4K3 w - -", "turbo"), "e4").includes("e6"));
// Fúria: captura para o lado
assert.ok(destinos(com("4k3/8/8/8/3pP3/8/8/4K3 w - -", "furia"), "e4").includes("d4"));
// Rei Guerreiro: rei anda longe
assert.ok(destinos(com("4k3/8/8/8/8/8/8/K7 w - -", "reiguerreiro"), "a1").includes("a7"));
// Lentidão: torre só 2 casas
assert.deepEqual(destinos(com("4k3/8/8/8/8/8/8/R5K1 w - -", "lentidao"), "a1"), ["a2", "a3", "b1", "c1"]);
// Portal: torre em a1 alcança h1 pela borda
assert.ok(destinos(com("4k3/8/8/8/8/8/8/R7 w - -".replace("R7", "R6K"), "portal"), "a1").includes("g1"));
assert.ok(destinos(com("4k3/8/8/8/8/8/7K/R7 w - -", "portal"), "a1").includes("h1"));
// Fantasmas: torre atravessa o próprio peão
assert.ok(destinos(com("4k3/8/8/8/8/8/P7/R3K3 w - -", "fantasma"), "a1").includes("a5"));
// Era do Gelo: cavalos parados
assert.deepEqual(destinos(com("4k3/8/8/8/8/8/8/1N2K3 w - -", "gelo", { tipo: "n" }), "b1"), []);
// Confusão: torre anda na diagonal
assert.ok(destinos(com("4k3/8/8/8/8/8/8/R3K3 w - -", "confusao"), "a1").includes("c3"));
// Cavalo Maluco: 3+1
assert.ok(destinos(com("4k3/8/8/8/8/8/8/1N2K3 w - -", "camelo"), "b1").includes("c4"));
// Caranguejo: peão de lado
assert.ok(destinos(com("4k3/8/8/8/4P3/8/8/4K3 w - -", "lateral"), "e4").includes("d4"));
// Canibalismo: torre come o próprio peão
assert.ok(destinos(com("4k3/8/8/8/8/8/P7/R3K3 w - -", "canibal"), "a1").includes("a2"));
// Sem Recuo: torre não volta
assert.ok(!destinos(com("4k3/8/8/8/R7/8/8/4K3 w - -", "semrecuo"), "a4").includes("a1"));
// Revolta: só peões e rei
assert.deepEqual(destinos(com("4k3/8/8/8/8/8/P7/R3K3 w - -", "revolta"), "a1"), []);
// Capturas Explosivas: a captura leva junto a torre vizinha (e poupa o peão)
r = A.aplicar(com("4k3/8/8/2rpp3/8/8/3Q4/4K3 w - -", "explosivo"), { de: "d2", para: "d5" });
assert.ok(!A.pecas(r.estado).c5 && A.pecas(r.estado).e5 && A.pecas(r.estado).d5.tipo === "q");
// Conversão: a torre inimiga vira minha, minha dama fica em d2
r = A.aplicar(com("4k3/8/8/3r4/8/8/3Q4/4K3 w - -", "conversao"), { de: "d2", para: "d5" });
assert.equal(A.pecas(r.estado).d5.cor, "brancas");
assert.ok(A.pecas(r.estado).d2);
// Peões Blindados
assert.ok(!destinos(com("4k3/8/8/3p4/8/8/3Q4/4K3 w - -", "blindados"), "d2").includes("d5"));
// Rede de segurança: congelou tudo que mexe → joga como no clássico (sem afogar)
const sozinho = com("4k3/8/8/8/8/8/8/N1K5 w - -".replace("N1K5", "NNK5"), "revolta");
assert.ok(todas(sozinho).length > 0);
// A regra vence depois de `ate`
r = A.aplicar(deFen("4k3/8/8/8/8/8/P7/R3K3 w - -", { ativa: { id: "paz", ate: 1 } }), { de: "a2", para: "a3" });
assert.equal(A.extras(r.estado).ativa, null);
console.log("✔ as 22 cartas de regra fazem o que dizem");

/* ---------------------------------------------------------- partidas aleatórias */
const vistas = new Set();
let cartas = 0, partidas = 0, regicidios = 0;
for (let g = 0; g < 300; g++) {
  let est = A.estadoInicial();
  let ultimaCarta = 0, nCarta = 0;
  for (let ply = 0; ply < 160; ply++) {
    if (A.resultado(est)) break;
    const lista = todas(est);
    assert.ok(lista.length, "tem lance se não acabou");
    const j = lista[Math.floor(Math.random() * lista.length)];
    const quem = A.vezDe(est);
    const r2 = A.aplicar(est, { de: j.de, para: j.para, promocao: j.promocao ? "q" : undefined });
    assert.ok(!r2.erro, r2.erro);
    est = r2.estado;
    // serializar e voltar dá o mesmo estado
    assert.deepEqual(A.desserializar(A.serializar(est)), est);
    const ex = A.extras(est);
    if (ex.carta && ex.carta.n !== nCarta) {
      const gap = ex.carta.lance - ultimaCarta;
      assert.ok(nCarta === 0 ? gap >= 6 && gap <= 10 : gap >= 6, `intervalo entre cartas: ${gap}`);
      ultimaCarta = ex.carta.lance; nCarta = ex.carta.n;
      vistas.add(ex.carta.id); cartas++;
      assert.equal(r2.lance.carta, ex.carta.n);
    }
    if (est.fim) { regicidios++; break; }
    const pecas = Object.values(A.pecas(est));
    assert.ok(pecas.some((p) => p.tipo === "k" && p.cor === "brancas") && pecas.some((p) => p.tipo === "k" && p.cor === "pretas"), "os dois reis continuam");
    // quem acabou de jogar nunca deixa o rei capturável (nem por causa da carta).
    // Com Contra-Captura "capturar" o rei mata o atacante: não é ameaça.
    const adversario = ex.ativa?.id !== "contra" && todas(est).some((l) => A.pecas(est)[l.para]?.tipo === "k" && A.pecas(est)[l.para]?.cor === quem);
    assert.ok(!adversario, `rei de ${quem} ficou capturável: ${A.historico(est).join(" ")}`);
  }
  partidas++;
}
assert.equal(regicidios, 0, "ninguém captura rei em partida de lances legais");
assert.equal(vistas.size, CARTAS.length, `cartas que nunca saíram: ${CARTAS.filter((c) => !vistas.has(c.id)).map((c) => c.id)}`);
console.log(`✔ ${partidas} partidas aleatórias, ${cartas} cartas, todas as ${CARTAS.length} apareceram`);

/* ---------------------------------------------------------- bot e motor */
for (const nivel of ["facil", "medio", "dificil"]) {
  let est = A.estadoInicial();
  for (let k = 0; k < 30 && !A.resultado(est); k++) {
    const t0 = Date.now();
    const j = await A.jogadaBot(est, nivel);
    assert.ok(Date.now() - t0 < 4000, `bot ${nivel} demorou ${Date.now() - t0} ms`);
    const r3 = A.aplicar(est, j);
    assert.ok(!r3.erro, `bot ${nivel}: ${r3.erro}`);
    est = r3.estado;
  }
}
// o bot pega a dama de graça
const j = await A.jogadaBot(deFen("4k3/8/8/3q4/8/8/8/3RK3 w - -"), "medio");
assert.deepEqual([j.de, j.para], ["d1", "d5"]);
const motor = new MotorPartida({ regrasId: "aleatorio", tempo: "livre" });
assert.ok(motor.jogar({ de: "e2", para: "e4" }, "brancas").ok);
assert.equal(motor.visao().extras.carta, null);
console.log("✔ bot nos 3 níveis e motor da partida");

/* ---------------------------------------------------------- online */
{
  const banco = {
    agora: () => Date.now(), atualizar: async () => {}, gravar: async () => {}, remover: async () => {},
    aoDesconectar: async () => {}, cancelarAoDesconectar: async () => {}, ouvirFilhos: () => () => {},
  };
  const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  globalThis.location ??= { search: "" };
  const host = new HostSala({ banco, salaId: "CAOS01", meuId: "h", meuNome: "Host",
    config: { nome: "Caos", variante: "aleatorio", tempo: "livre", privada: false, vagasFila: 3, permiteEspectadores: true, rotacao: "vencedorFica" } });
  const ch = new ClienteSala({ transporte: await host.iniciar(), meuId: "h", meuNome: "Host" });
  await ch.iniciar();
  const [a, b] = criarParLocal();
  host.novaConexao(a, { id: "a" });
  const ca = new ClienteSala({ transporte: b, meuId: "a", meuNome: "Ana" });
  await ca.iniciar(); await espera();
  ch.sentar("brancas"); await espera();
  ca.sentar(); await espera();
  const est = (c) => A.desserializar(c.estado.partida.tabuleiro);
  let cartasOnline = 0, feitos = 0;
  for (let k = 0; k < 40 && !A.resultado(est(ch)); k++) {
    const e = est(ch);
    const c = A.vezDe(e) === "brancas" ? ch : ca;
    c.jogar(await A.jogadaBot(e, "facil")); await espera();
    feitos++;
    assert.equal(ch.estado.partida.lances.length, feitos, "o host aceitou o lance");
    cartasOnline = A.extras(est(ca)).carta?.n || 0;
  }
  assert.ok(cartasOnline >= 3, `saíram cartas online (${cartasOnline})`);
  assert.deepEqual(est(ch), est(ca), "as duas réplicas veem o mesmo tabuleiro e as mesmas cartas");
  await host.encerrar();
  console.log(`✔ online: ${feitos} lances pelo host, ${cartasOnline} cartas, réplicas iguais`);
}

console.log("\nSuper Aleatório: tudo certo ✔");
process.exit(0);
