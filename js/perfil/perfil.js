/**
 * perfil.js — Dados do jogador salvos no aparelho (localStorage):
 * moedas, itens comprados/equipados, estatísticas e histórico recente.
 *
 *   obterPerfil()                  cópia somente-leitura do perfil
 *   registrarPartida(dados)        soma estatísticas e paga as moedas → recompensa
 *   comprar(id) / equipar(id)      lojinha
 *   aplicarVisual()                pinta tabuleiro, peças e arena com o que está equipado
 *   aoMudarPerfil(fn)              avisa a interface (moedas no topo etc.)
 *
 * Tudo passa por salvar(); se o navegador bloquear o armazenamento (modo
 * privado), o jogo segue funcionando só na memória.
 * A cópia na nuvem (conta Google) fica em nuvem.js: ela recebe cada salvamento
 * por definirSincronizador() e devolve o perfil da conta com substituirPerfil().
 */
import { ITEM, ITENS, PADRAO, RECOMPENSAS } from "./catalogo.js";
import { definirEstiloPecas, estiloDoItemPecas } from "../ui/pecas.js";
import { eloDe, trofeusDaPartida, aplicarTrofeus } from "./elos.js";

const CHAVE = "xadrez.perfil";
const MAX_HISTORICO = 20;
const ouvintes = new Set();

/**
 * @param {boolean} [boasVindas=true]  false ao sair da conta: o presente de
 *   boas-vindas já foi dado neste aparelho (senão sair/entrar viraria moeda grátis).
 */
function novoPerfil(boasVindas = true) {
  const bonus = boasVindas ? RECOMPENSAS.INICIAIS : 0;
  return {
    v: 1,
    criadoEm: Date.now(),
    atualizadoEm: 0,  // relógio do último salvamento: decide quem é mais novo (aparelho × nuvem)
    contaUid: "",     // conta Google dona deste perfil ("" = visitante, só neste aparelho)
    bonusInicial: bonus,
    moedas: bonus,
    moedasGanhas: bonus,
    possui: ITENS.filter((i) => i.preco === 0).map((i) => i.id),
    equipado: { ...PADRAO },
    foto: "",         // avatar com foto própria: imagem pequena (data URL JPEG ~10 KB)
    stats: {
      partidas: 0, vitorias: 0, derrotas: 0, empates: 0,
      seqAtual: 0, seqMelhor: 0,
      bot: {}, // nível → { v, d, e }
      online: { v: 0, d: 0, e: 0 },
      batalhasV: 0, batalhasD: 0, reisDerrubados: 0, xequeMates: 0,
    },
    ultimaVitoriaDia: "",
    historico: [], // { data, modo, nivel?, resultado, adversario, motivo, moedas }
    chaves: [],    // partidas online já pagas (não paga duas vezes a mesma)
    apostas: {},   // fichas no pote de uma partida online com aposta: chave → valor
    vitoriasDia: { dia: "", adv: {} }, // vitórias online PAGAS hoje contra cada adversário (anti-farm)
    ranq: ranqNova(), // ranqueada: troféus, elo e sequência
  };
}

/** Ranqueada zerada. chaves = partidas já contadas (não conta duas vezes). */
function ranqNova() {
  return { trofeus: 0, recorde: 0, seq: 0, seqMelhor: 0, v: 0, d: 0, e: 0, chaves: [], hist: [] };
}

function ranqValida(r) {
  const n = ranqNova();
  if (!r || typeof r !== "object") return n;
  const int = (x) => Math.max(0, Math.floor(Number(x) || 0));
  for (const k of ["trofeus", "recorde", "seq", "seqMelhor", "v", "d", "e"]) n[k] = int(r[k]);
  n.recorde = Math.max(n.recorde, n.trofeus);
  n.chaves = lista(r.chaves).filter((c) => typeof c === "string").slice(-40);
  n.hist = lista(r.hist).filter((h) => h && typeof h === "object").slice(0, 15);
  return n;
}

/** O banco da nuvem guarda listas como objetos {0:..,1:..} e apaga as vazias. */
const lista = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);

/**
 * Completa um perfil lido (do aparelho ou da nuvem) com os valores padrão:
 * campos novos de versões futuras ganham valor inicial. null se não for perfil.
 */
export function normalizarPerfil(bruto) {
  if (bruto?.v !== 1) return null;
  const p = novoPerfil();
  const st = bruto.stats || {};
  return {
    ...p, ...bruto,
    // perfis de antes deste campo ganharam as boas-vindas
    bonusInicial: bruto.bonusInicial ?? RECOMPENSAS.INICIAIS,
    stats: { ...p.stats, ...st, bot: { ...(st.bot || {}) }, online: { ...p.stats.online, ...(st.online || {}) } },
    equipado: { ...p.equipado, ...(bruto.equipado || {}) },
    possui: [...new Set([...p.possui, ...lista(bruto.possui)])],
    historico: lista(bruto.historico),
    chaves: lista(bruto.chaves),
    apostas: apostasValidas(bruto.apostas),
    vitoriasDia: vitoriasDiaValidas(bruto.vitoriasDia),
    foto: fotoValida(bruto.foto) ? bruto.foto : "",
    ranq: ranqValida(bruto.ranq),
  };
}

function vitoriasDiaValidas(x) {
  const r = { dia: typeof x?.dia === "string" ? x.dia : "", adv: {} };
  if (x?.adv && typeof x.adv === "object") {
    for (const [k, v] of Object.entries(x.adv)) if (Number.isFinite(v) && v > 0) r.adv[k] = Math.floor(v);
  }
  return r;
}

function apostasValidas(a) {
  const r = {};
  if (a && typeof a === "object") {
    for (const [k, v] of Object.entries(a)) if (typeof k === "string" && Number.isFinite(v) && v > 0) r[k] = Math.floor(v);
  }
  return r;
}

/** Só aceita imagem em base64 (vai direto num src): nada de texto solto. */
const FOTO_MAX = 120_000;
function fotoValida(f) {
  return typeof f === "string" && f.length < FOTO_MAX && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f);
}

let perfil = carregar();

function carregar() {
  try {
    const p = normalizarPerfil(JSON.parse(localStorage.getItem(CHAVE) || "null"));
    if (p) return p;
  } catch { /* corrompido ou bloqueado: começa do zero */ }
  return novoPerfil();
}

let relogio = () => Date.now();
let sincronizar = null;

/** nuvem.js: relógio do servidor (aparelhos com hora errada não "ganham" a briga). */
export function definirRelogio(fn) { relogio = fn; }
/** nuvem.js: recebe uma cópia do perfil a cada salvamento. */
export function definirSincronizador(fn) { sincronizar = fn; }

function salvar({ daNuvem = false } = {}) {
  if (!daNuvem) perfil.atualizadoEm = Math.max(relogio(), (perfil.atualizadoEm || 0) + 1);
  try { localStorage.setItem(CHAVE, JSON.stringify(perfil)); } catch { /* sem armazenamento */ }
  for (const fn of ouvintes) { try { fn(obterPerfil()); } catch (e) { console.error(e); } }
  if (!daNuvem && sincronizar) { try { sincronizar(obterPerfil()); } catch (e) { console.error(e); } }
}

/**
 * Troca o perfil inteiro (nuvem.js: ao entrar na conta, ao chegar uma versão
 * mais nova de outro aparelho ou ao sair).
 * @param {object} novo
 * @param {{daNuvem?: boolean}} [o]  daNuvem: veio da nuvem, não precisa reenviar
 */
export function substituirPerfil(novo, o = {}) {
  perfil = normalizarPerfil(novo) || novoPerfil(false);
  salvar(o);
  aplicarVisual();
}

/** Perfil zerado de visitante, sem as boas-vindas (usado ao sair da conta). */
export function perfilVisitante() { return novoPerfil(false); }

/**
 * Junta o progresso feito como visitante neste aparelho a uma conta que já
 * existia (criada em outro aparelho). Soma moedas e estatísticas, une itens
 * e histórico. As moedas de boas-vindas do visitante não entram: senão cada
 * aparelho novo daria 50 moedas grátis para a mesma conta.
 */
export function mesclarPerfis(contaBruta, visitanteBruto) {
  const a = normalizarPerfil(contaBruta) || novoPerfil();
  const g = normalizarPerfil(visitanteBruto) || novoPerfil(false);
  const extra = (n) => Math.max(0, n - (g.bonusInicial || 0));
  const sa = a.stats, sg = g.stats;
  const soma = (k) => (sa[k] || 0) + (sg[k] || 0);
  const bot = { ...sa.bot };
  for (const [n, x] of Object.entries(sg.bot)) {
    const y = bot[n] || { v: 0, d: 0, e: 0 };
    bot[n] = { v: y.v + (x.v || 0), d: y.d + (x.d || 0), e: y.e + (x.e || 0) };
  }
  const possuiTudo = [...new Set([...a.possui, ...g.possui])];
  return {
    ...a,
    criadoEm: Math.min(a.criadoEm || Date.now(), g.criadoEm || Date.now()),
    moedas: a.moedas + extra(g.moedas),
    moedasGanhas: a.moedasGanhas + extra(g.moedasGanhas),
    possui: possuiTudo,
    foto: a.foto || g.foto,
    stats: {
      ...sa,
      partidas: soma("partidas"), vitorias: soma("vitorias"), derrotas: soma("derrotas"), empates: soma("empates"),
      batalhasV: soma("batalhasV"), batalhasD: soma("batalhasD"),
      reisDerrubados: soma("reisDerrubados"), xequeMates: soma("xequeMates"),
      seqMelhor: Math.max(sa.seqMelhor, sg.seqMelhor),
      bot,
      online: { v: sa.online.v + sg.online.v, d: sa.online.d + sg.online.d, e: sa.online.e + sg.online.e },
    },
    ultimaVitoriaDia: g.ultimaVitoriaDia === hoje() ? hoje() : a.ultimaVitoriaDia,
    historico: [...a.historico, ...g.historico].sort((x, y) => y.data - x.data).slice(0, MAX_HISTORICO),
    chaves: [...new Set([...a.chaves, ...g.chaves])].slice(-30),
    // limite diário: junta as contagens de hoje dos dois lados (fica com o maior)
    vitoriasDia: juntarVitoriasDia(a.vitoriasDia, g.vitoriasDia),
    // ranqueada: fica a de mais troféus (não dá para somar elos)
    ranq: g.ranq.trofeus > a.ranq.trofeus ? g.ranq : a.ranq,
  };
}

function juntarVitoriasDia(a, g) {
  const d = hoje();
  const r = { dia: d, adv: {} };
  for (const x of [a, g]) {
    if (x?.dia !== d) continue;
    for (const [k, v] of Object.entries(x.adv)) r.adv[k] = Math.max(r.adv[k] || 0, v);
  }
  return r;
}

/** Saldo atual (sem copiar o perfil inteiro). */
export function moedasAtuais() { return perfil.moedas; }

/** Cópia profunda: a interface nunca mexe no original. */
export function obterPerfil() { return structuredClone(perfil); }

/** Chama fn(perfil) sempre que algo mudar. Retorna a função para cancelar. */
export function aoMudarPerfil(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

export function possui(id) { return perfil.possui.includes(id); }
export function equipado(cat) {
  const id = perfil.equipado[cat];
  if (id === "av-foto" && !perfil.foto) return ITEM[PADRAO.avatar]; // foto apagada: volta ao padrão
  return ITEM[id] || ITEM[PADRAO[cat]];
}

/**
 * HTML do avatar equipado: a foto do jogador ou o emoji.
 * Seguro para innerHTML (a foto passou por fotoValida, o emoji vem do catálogo).
 */
export function avatarHtml() {
  const item = equipado("avatar");
  return item.foto ? `<img class="avatar-foto" src="${perfil.foto}" alt="" draggable="false">` : item.emoji;
}

/** Avatar para mandar a outro jogador: { f: foto (dataURL) } ou { e: emoji }. */
export function avatarParaRede() {
  const item = equipado("avatar");
  return item.foto && perfil.foto ? { f: perfil.foto } : { e: item.emoji || "🙂" };
}

const EMOJIS_AVATAR = new Set(ITENS.filter((i) => i.cat === "avatar" && i.emoji).map((i) => i.emoji));
/** Emojis de avatar da loja (para quem vem da mesa). */
export const emojisDeAvatar = () => [...EMOJIS_AVATAR];

/**
 * HTML de um avatar que veio da rede. Só aceita foto em dataURL de imagem
 * (sem aspas nem nada que escape do atributo) ou um emoji da loja.
 */
export function avatarDeRede(av) {
  if (av && fotoValida(av.f)) return `<img class="avatar-foto" src="${av.f}" alt="" draggable="false">`;
  return av && EMOJIS_AVATAR.has(av.e) ? av.e : "🙂";
}

/** A foto enviada pelo jogador ("" se não tem). */
export function fotoDoPerfil() { return perfil.foto; }

/** Guarda a foto (já recortada e reduzida) e já veste. */
export function definirFoto(dataUrl) {
  if (!fotoValida(dataUrl)) return { erro: "Não deu para usar essa imagem." };
  perfil.foto = dataUrl;
  perfil.equipado.avatar = "av-foto";
  salvar();
  return { ok: true };
}

export function removerFoto() {
  perfil.foto = "";
  if (perfil.equipado.avatar === "av-foto") perfil.equipado.avatar = PADRAO.avatar;
  salvar();
  return { ok: true };
}

/* ------------------------------------------------------------------ loja */

/** @returns {{ok:true}|{erro:string}} */
export function comprar(id) {
  const item = ITEM[id];
  if (!item) return { erro: "Item não existe" };
  if (possui(id)) return { erro: "Você já tem esse item" };
  if (perfil.moedas < item.preco) return { erro: `Faltam ${item.preco - perfil.moedas} moedas` };
  perfil.moedas -= item.preco;
  perfil.possui.push(id);
  perfil.equipado[item.cat] = id; // comprou, já veste
  salvar();
  aplicarVisual();
  return { ok: true };
}

export function equipar(id) {
  const item = ITEM[id];
  if (!item || !possui(id)) return { erro: "Você ainda não tem esse item" };
  if (item.foto && !perfil.foto) return { erro: "Envie uma foto primeiro" };
  perfil.equipado[item.cat] = id;
  salvar();
  aplicarVisual();
  return { ok: true };
}

/* ------------------------------------------------------------------ partidas */

/**
 * Conta as batalhas RPG que "minha cor" venceu/perdeu, lendo o histórico
 * (lances com ⚔✔ = atacante ganhou, ⚔✖ = defesa segurou). Os lances
 * alternam cores a partir das brancas. Como lê o histórico FINAL, desfazer
 * lances contra o bot não deixa "farmar" batalhas.
 */
export function contarBatalhas(historico, minhaCor) {
  let v = 0, d = 0;
  (historico || []).forEach((san, i) => {
    if (typeof san !== "string" || !san.includes("⚔")) return;
    const atacante = i % 2 === 0 ? "brancas" : "pretas";
    const venceu = san.includes("✔") ? atacante : atacante === "brancas" ? "pretas" : "brancas";
    if (venceu === minhaCor) v++; else d++;
  });
  return { v, d };
}

const hoje = () => new Date().toLocaleDateString("pt-BR");

/**
 * Partida online curta demais para valer (desistiu, saiu ou perdeu no tempo antes
 * de LANCES_MINIMOS lances, contando os dois lados). "cancelada" já devolve sozinha.
 * Sem o número de lances (versões antigas) vale como antes.
 */
export function partidaCurta(lances, tipoFim) {
  return Number.isFinite(lances) && lances < RECOMPENSAS.LANCES_MINIMOS && tipoFim !== "cancelada";
}

/* ------------------------------------------------------------------ apostas */

/**
 * Aposta online: quando a partida começa, as fichas de cada jogador saem da
 * carteira e vão para o "pote" (ficam guardadas em perfil.apostas[chave]).
 * Assim, fechar o app ou cair no meio da partida não salva ninguém de perder.
 * No fim, resolverAposta() paga: vitória = o pote inteiro (as suas fichas +
 * as do adversário), empate (inclusive afogamento) = suas fichas de volta,
 * derrota = nada.
 * @returns {number} quanto foi para o pote (0 se esta aposta já foi feita/paga)
 */
export function reservarAposta(chave, valor) {
  valor = Math.floor(Number(valor) || 0);
  if (!chave || valor <= 0 || perfil.apostas[chave] != null || perfil.chaves.includes(chave)) return 0;
  const v = Math.min(valor, perfil.moedas);
  if (v <= 0) return 0;
  // Uma partida por vez: uma aposta antiga ainda aberta é de uma partida abandonada (perdida).
  perfil.apostas = { [chave]: v };
  perfil.moedas -= v;
  salvar();
  return v;
}

/** Esta aposta já foi reservada ou paga? */
export function apostaFeita(chave) {
  return perfil.apostas[chave] != null || perfil.chaves.includes(chave);
}

/** Linha da recompensa para o resultado de uma aposta (sem salvar). */
function linhaAposta(chave, resultado, tipoFim, lances) {
  const v = perfil.apostas[chave];
  if (v == null) return null;
  delete perfil.apostas[chave];
  perfil.chaves = [...perfil.chaves, chave].slice(-30);
  // Defesa: entrou e desistiu/saiu logo (ou conta "laranja" entregando fichas)
  // → ninguém leva o pote, cada um recebe as suas de volta.
  if (partidaCurta(lances, tipoFim)) return { texto: `🎰 Aposta devolvida (partida curta: menos de ${RECOMPENSAS.LANCES_MINIMOS} lances)`, valor: v, apostado: v };
  if (resultado === "vitoria") return { texto: `🎰 Aposta ganha: pote de ${v * 2} fichas`, valor: v * 2, apostado: v };
  if (resultado === "empate") {
    const motivo = tipoFim === "afogamento" ? "afogamento" : tipoFim === "cancelada" ? "partida cancelada" : "empate";
    return { texto: `🎰 Aposta devolvida (${motivo})`, valor: v, apostado: v };
  }
  return { texto: `🎰 Aposta perdida`, valor: v, apostado: v, perda: true };
}

/**
 * Resolve só a aposta (quando a partida não entra no perfil, ex.: acabou antes
 * de eu ver um lance). Mesmo formato de registrarPartida, ou null se não havia aposta.
 */
export function resolverAposta(chave, resultado, tipoFim, lances) {
  const l = linhaAposta(chave, resultado, tipoFim, lances);
  if (!l) return null;
  const total = l.perda ? 0 : l.valor;
  perfil.moedas += total;
  perfil.moedasGanhas += Math.max(0, total - l.apostado);
  salvar();
  return { total, linhas: [l], saldo: perfil.moedas };
}

/**
 * Registra o fim de uma partida que vale para o perfil (contra o bot ou online).
 * @param {object} o
 * @param {"bot"|"online"} o.modo
 * @param {"vitoria"|"derrota"|"empate"} o.resultado
 * @param {string} [o.nivel]        nível do bot
 * @param {string} [o.adversario]
 * @param {string} [o.motivo]       "por xeque-mate"...
 * @param {string} [o.tipoFim]      tipo do resultado (xequeMate, regicidio...)
 * @param {number} o.lances         quantos lances a partida teve
 * @param {{v:number,d:number}} [o.batalhas]
 * @param {string} [o.chave]        identificador único (online): não paga duas vezes
 * @param {string} [o.aposta]       chave da aposta desta partida (online com aposta)
 * @returns {{total:number, linhas:{texto:string, valor:number}[], saldo:number}|null}
 */
export function registrarPartida(o) {
  if (o.chave) {
    if (perfil.chaves.includes(o.chave)) return o.aposta ? resolverAposta(o.aposta, o.resultado, o.tipoFim, o.lances) : null;
    perfil.chaves = [...perfil.chaves, o.chave].slice(-30);
  }
  const R = RECOMPENSAS, s = perfil.stats;
  const linhas = [];
  const vitoria = o.resultado === "vitoria", empate = o.resultado === "empate";
  const base = o.modo === "bot" ? (R.BOT[o.nivel] ?? R.BOT.medio) : R.ONLINE_VITORIA;
  const valeu = o.lances >= R.LANCES_MINIMOS || vitoria;
  // Defesa: online curta demais (entrou e desistiu/saiu) não vale nada — nem pote.
  if (o.modo === "online" && partidaCurta(o.lances, o.tipoFim)) return registrarAnulada(o);
  // Defesa: vitórias online que pagam moedas contra o MESMO adversário, por dia.
  let limitado = false;
  if (vitoria && o.modo === "online" && o.adversarioId) {
    if (perfil.vitoriasDia.dia !== hoje()) perfil.vitoriasDia = { dia: hoje(), adv: {} };
    const n = perfil.vitoriasDia.adv[o.adversarioId] || 0;
    if (n >= R.VITORIAS_MESMO_ADV_DIA) limitado = true;
    else perfil.vitoriasDia.adv[o.adversarioId] = n + 1;
  }

  // --- estatísticas
  s.partidas++;
  if (vitoria) { s.vitorias++; s.seqAtual++; s.seqMelhor = Math.max(s.seqMelhor, s.seqAtual); }
  else if (empate) { s.empates++; s.seqAtual = 0; }
  else { s.derrotas++; s.seqAtual = 0; }
  const chaveRes = vitoria ? "v" : empate ? "e" : "d";
  if (o.modo === "bot") {
    s.bot[o.nivel] ||= { v: 0, d: 0, e: 0 };
    s.bot[o.nivel][chaveRes]++;
  } else s.online[chaveRes]++;
  const bat = o.batalhas || { v: 0, d: 0 };
  s.batalhasV += bat.v;
  s.batalhasD += bat.d;
  const derrubouRei = vitoria && o.tipoFim === "regicidio";
  if (derrubouRei) s.reisDerrubados++;
  if (vitoria && o.tipoFim === "xequeMate") s.xequeMates++;

  // --- moedas
  const rotulo = o.modo === "bot" ? `contra o bot (${o.nomeNivel || o.nivel})` : "online";
  if (limitado) { /* já ganhou demais deste adversário hoje: só a aposta conta */ }
  else if (vitoria) linhas.push({ texto: `Vitória ${rotulo}`, valor: base });
  else if (empate && valeu) linhas.push({ texto: `Empate ${rotulo}`, valor: Math.round(base * R.EMPATE_FRACAO) });
  else if (valeu) linhas.push({ texto: "Participação", valor: R.DERROTA });
  if (bat.v && valeu && !limitado) linhas.push({ texto: `Batalhas vencidas × ${bat.v}`, valor: bat.v * R.BATALHA_VENCIDA });
  if (derrubouRei && !limitado) linhas.push({ texto: "Rei derrubado em batalha", valor: R.REI_DERRUBADO });
  if (vitoria && !limitado && perfil.ultimaVitoriaDia !== hoje()) {
    perfil.ultimaVitoriaDia = hoje();
    linhas.push({ texto: "Primeira vitória do dia", valor: R.PRIMEIRA_VITORIA_DIA });
  }
  if (vitoria && !limitado && s.seqAtual >= 3) linhas.push({ texto: `Sequência de ${s.seqAtual} vitórias`, valor: R.SEQUENCIA });

  // aposta (independe do mínimo de lances: as fichas já estavam no pote)
  const aposta = o.aposta ? linhaAposta(o.aposta, o.resultado, o.tipoFim, o.lances) : null;
  if (aposta) linhas.push(aposta);

  const total = linhas.reduce((a, l) => a + (l.perda ? 0 : l.valor), 0);
  perfil.moedas += total;
  perfil.moedasGanhas += Math.max(0, total - (aposta?.apostado || 0));
  perfil.historico = [{
    data: Date.now(), modo: o.modo, nivel: o.nivel, resultado: o.resultado,
    adversario: o.adversario || "", motivo: o.motivo || "",
    moedas: total - (aposta?.apostado || 0), // saldo líquido da partida (a aposta saiu da carteira no início)
  }, ...perfil.historico].slice(0, MAX_HISTORICO);
  salvar();
  const aviso = limitado ? `Você já venceu ${R.VITORIAS_MESMO_ADV_DIA}× ${o.adversario || "este adversário"} hoje: vitórias contra a mesma pessoa voltam a pagar amanhã.` : "";
  return { total, linhas, saldo: perfil.moedas, aviso };
}

/* ------------------------------------------------------------------ ranqueada */

/** Troféus, elo e sequência da ranqueada (cópia). */
export function ranqueadaAtual() { return structuredClone(perfil.ranq); }

/**
 * Conta uma partida ranqueada (uma vez só por chave).
 * @param {object} o
 * @param {string} o.chave
 * @param {"vitoria"|"derrota"|"empate"} o.resultado
 * @param {boolean} [o.afogamento]
 * @param {number} [o.trofeusAdversario]
 * @param {string} [o.adversario]   nome
 * @param {string} [o.variante]
 * @returns {{delta:number, antes:number, depois:number, eloAntes:object, eloDepois:object, subiu:boolean, caiu:boolean, seq:number}|null}
 */
export function registrarRanqueada(o) {
  const r = perfil.ranq;
  if (!o.chave || r.chaves.includes(o.chave)) return null;
  r.chaves = [...r.chaves, o.chave].slice(-40);
  const antes = r.trofeus;
  const bruto = trofeusDaPartida(o.resultado, { afogamento: o.afogamento, meus: antes, adversario: o.trofeusAdversario ?? antes });
  const depois = aplicarTrofeus(antes, bruto);
  r.trofeus = depois;
  r.recorde = Math.max(r.recorde, depois);
  if (o.resultado === "vitoria") { r.v++; r.seq++; r.seqMelhor = Math.max(r.seqMelhor, r.seq); }
  else if (o.resultado === "derrota") { r.d++; r.seq = 0; }
  else { r.e++; r.seq = 0; }
  const delta = depois - antes;
  r.hist = [{ data: Date.now(), resultado: o.resultado, delta, adversario: o.adversario || "", variante: o.variante || "", afogamento: Boolean(o.afogamento) }, ...r.hist].slice(0, 15);
  salvar();
  const eloAntes = eloDe(antes), eloDepois = eloDe(depois);
  return {
    delta, antes, depois, eloAntes, eloDepois, seq: r.seq,
    subiu: eloDepois.min > eloAntes.min, caiu: eloDepois.min < eloAntes.min,
  };
}

/** Partida online curta demais: não conta nas estatísticas, não paga, devolve o pote. */
function registrarAnulada(o) {
  const aposta = o.aposta ? linhaAposta(o.aposta, o.resultado, o.tipoFim, o.lances) : null;
  const total = aposta ? aposta.valor : 0;
  perfil.moedas += total;
  perfil.historico = [{
    data: Date.now(), modo: o.modo, resultado: o.resultado,
    adversario: o.adversario || "", motivo: `${o.motivo || ""} · anulada (curta)`, moedas: 0,
  }, ...perfil.historico].slice(0, MAX_HISTORICO);
  salvar();
  return {
    total, linhas: aposta ? [aposta] : [], saldo: perfil.moedas, anulada: true,
    aviso: `Partida anulada: com menos de ${RECOMPENSAS.LANCES_MINIMOS} lances não vale vitória, derrota nem fichas.`,
  };
}

/* ------------------------------------------------------------------ visual */

/* ---- estampas das peças (no viewBox 0..100 de cada peça: userSpaceOnUse) ---- */

/** Bandeiras desenhadas para cobrir a área da peça (corpo vai de x≈23 a 77). */
const BANDEIRAS = {
  br: `<rect width="100" height="100" fill="#009c3b"/><path d="M50 18 L88 50 L50 82 L12 50 Z" fill="#ffdf00"/><circle cx="50" cy="50" r="17" fill="#002776"/><path d="M33.5 46 Q50 40 66.5 50" stroke="#fff" stroke-width="3" fill="none"/>`,
  ar: `<rect width="100" height="100" fill="#74acdf"/><rect y="34" width="100" height="32" fill="#fff"/><circle cx="50" cy="50" r="7" fill="#f6b40e" stroke="#85340a" stroke-width="1"/>`,
  pt: `<rect width="100" height="100" fill="#da291c"/><rect width="42" height="100" fill="#046a38"/><circle cx="42" cy="50" r="12" fill="none" stroke="#ffe600" stroke-width="3"/><path d="M37 44 H47 V52 Q47 57 42 58 Q37 57 37 52 Z" fill="#fff" stroke="#da291c" stroke-width="1.5"/>`,
  es: `<rect width="100" height="100" fill="#aa151b"/><rect y="28" width="100" height="44" fill="#f1bf00"/><rect x="36" y="42" width="10" height="14" rx="2" fill="#aa151b"/>`,
  it: `<rect width="41" height="100" fill="#009246"/><rect x="41" width="18" height="100" fill="#fff"/><rect x="59" width="41" height="100" fill="#ce2b37"/>`,
  fr: `<rect width="41" height="100" fill="#0055a4"/><rect x="41" width="18" height="100" fill="#fff"/><rect x="59" width="41" height="100" fill="#ef4135"/>`,
  de: `<rect width="100" height="34" fill="#151515"/><rect y="34" width="100" height="30" fill="#dd0000"/><rect y="64" width="100" height="36" fill="#ffce00"/>`,
  jp: `<rect width="100" height="100" fill="#fff"/><circle cx="50" cy="48" r="15" fill="#bc002d"/>`,
};

function estampa(id, tipo, cores, bandeira) {
  const [c0, c1, c2] = cores;
  if (tipo === "bandeira")
    return `<pattern id="${id}" data-skin patternUnits="userSpaceOnUse" width="100" height="100">${BANDEIRAS[bandeira] || ""}</pattern>`;
  if (tipo === "risca") // risca de giz do terno
    return `<pattern id="${id}" data-skin patternUnits="userSpaceOnUse" width="6" height="100"><rect width="6" height="100" fill="${c1}"/><rect x="0" width="1.4" height="100" fill="${c0}" opacity=".55"/><rect x="3" width="3" height="100" fill="${c2}" opacity=".18"/></pattern>`;
  // camuflado: manchas em 4 tons
  return `<pattern id="${id}" data-skin patternUnits="userSpaceOnUse" width="34" height="34">
    <rect width="34" height="34" fill="${c1}"/>
    <path fill="${c2}" d="M1 5 q6 -5 12 0 q4 6 -2 10 q-8 3 -10 -4 z M19 18 q8 -4 12 3 q2 7 -6 8 q-8 0 -6 -11 z"/>
    <path fill="${c0}" d="M17 1 q6 -1 8 5 q-1 5 -7 4 q-4 -3 -1 -9 z M3 21 q6 -2 9 4 q0 6 -7 5 q-4 -3 -2 -9 z"/>
    <path fill="#000" fill-opacity=".45" d="M11 12 q4 -2 7 2 q-1 5 -6 4 q-3 -2 -1 -6 z M27 7 q4 -1 5 3 q-1 3 -5 2 z M14 28 q3 -2 5 1 q-1 3 -4 3 z"/>
  </pattern>`;
}

/** Gradientes e estampas SVG das peças de cada estilo (#g-brancas-<id>, #e-brancas-<id>...). */
function instalarGradientes() {
  const defs = document.querySelector("#defs-pecas defs");
  if (!defs || defs.querySelector("[data-skin]")) return;
  const grad = (id, cores, radial) => radial
    ? `<radialGradient id="${id}" data-skin cx=".35" cy=".35" r=".7">${cores.map((c, i) => `<stop offset="${[0, 0.5, 1][i]}" stop-color="${c}"/>`).join("")}</radialGradient>`
    : `<linearGradient id="${id}" data-skin x1="0" y1="0" x2="1" y2="0.35">${cores.map((c, i) => `<stop offset="${[0, 0.45, 1][i]}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  let html = "";
  for (const it of ITENS.filter((i) => i.cat === "pecas")) {
    html += grad(`g-brancas-${it.id}`, it.brancas) + grad(`g-pretas-${it.id}`, it.pretas)
      + grad(`g-joia-brancas-${it.id}`, it.joiaB, true) + grad(`g-joia-pretas-${it.id}`, it.joiaP, true);
    if (it.padrao) {
      html += estampa(`e-brancas-${it.id}`, it.padrao, it.brancas, it.bandeiras?.[0])
        + estampa(`e-pretas-${it.id}`, it.padrao, it.pretas, it.bandeiras?.[1]);
    }
  }
  defs.insertAdjacentHTML("beforeend", html);
}

/* ---- texturas dos tabuleiros (uma imagem por casa, por cima da cor) ---- */
// aspas simples codificadas: o valor também vai dentro de style="..." na vitrine da loja
const svgUrl = (corpo) => `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' preserveAspectRatio='none'>${corpo}</svg>`).replace(/'/g, "%27")}')`;
const TEXTURAS = {
  camo: [
    `<path fill='#000' fill-opacity='.13' d='M2 6 q8 -6 15 0 q5 8 -3 12 q-10 3 -12 -5 z M22 22 q10 -5 15 4 q2 9 -8 10 q-10 0 -7 -14 z'/><path fill='#fff' fill-opacity='.12' d='M24 2 q7 -1 9 6 q-1 6 -8 5 q-5 -4 -1 -11 z M5 27 q7 -2 10 5 q0 6 -8 6 q-5 -4 -2 -11 z'/>`,
    `<path fill='#000' fill-opacity='.22' d='M3 4 q9 -5 15 1 q4 8 -4 11 q-10 2 -11 -6 z M21 20 q11 -4 15 5 q1 9 -9 9 q-9 -1 -6 -14 z'/><path fill='#fff' fill-opacity='.1' d='M22 3 q8 -1 9 6 q-2 6 -9 4 q-4 -4 0 -10 z M4 26 q8 -2 10 5 q-1 7 -9 6 q-4 -5 -1 -11 z'/>`],
  pedra: [
    `<path d='M0 13 H40 M0 27 H40 M14 0 V13 M30 13 V27 M10 27 V40' stroke='#000' stroke-opacity='.14' stroke-width='1.2' fill='none'/><path d='M22 4 l3 4 l-2 3' stroke='#000' stroke-opacity='.12' fill='none'/>`,
    `<path d='M0 13 H40 M0 27 H40 M14 0 V13 M30 13 V27 M10 27 V40' stroke='#000' stroke-opacity='.28' stroke-width='1.4' fill='none'/><path d='M0 13.8 H40 M0 27.8 H40' stroke='#fff' stroke-opacity='.12' fill='none'/>`],
  risca: [
    `<path d='M5 0 V40 M15 0 V40 M25 0 V40 M35 0 V40' stroke='#fff' stroke-opacity='.45' stroke-width='.6'/>`,
    `<path d='M5 0 V40 M15 0 V40 M25 0 V40 M35 0 V40' stroke='#fff' stroke-opacity='.22' stroke-width='.6'/>`],
  grama: [
    `<rect width='20' height='40' fill='#fff' fill-opacity='.1'/><path d='M6 34 l1 -4 l1 4 M28 12 l1 -4 l1 4 M30 30 l1 -3 l1 3' stroke='#2e6b1f' stroke-opacity='.35' fill='none'/>`,
    `<rect width='20' height='40' fill='#fff' fill-opacity='.08'/><path d='M8 14 l1 -4 l1 4 M26 32 l1 -4 l1 4' stroke='#163d0e' stroke-opacity='.4' fill='none'/>`],
  sakura: [
    `<g fill='#ff8fc0' fill-opacity='.35'><path d='M30 8 q4 -4 6 0 q-2 5 -6 0 z'/><path d='M8 30 q3 -3 5 0 q-2 4 -5 0 z'/></g>`,
    `<g fill='#fff' fill-opacity='.35'><path d='M29 27 q4 -4 6 0 q-2 5 -6 0 z'/><path d='M7 9 q3 -3 5 0 q-2 4 -5 0 z'/></g>`],
  bizarro: [
    `<g fill='#a8326e' fill-opacity='.18'><circle cx='30' cy='30' r='3'/><circle cx='36' cy='24' r='2'/><circle cx='24' cy='36' r='2'/><circle cx='36' cy='36' r='2.4'/></g>`,
    `<g fill='#000' fill-opacity='.22'><circle cx='30' cy='30' r='3'/><circle cx='36' cy='24' r='2'/><circle cx='24' cy='36' r='2'/><circle cx='36' cy='36' r='2.4'/></g><path d='M4 4 l8 2 M4 9 l6 1.5' stroke='#ffe066' stroke-opacity='.35' stroke-width='1.2'/>`],
  doce: [
    `<g stroke-width='2.4' stroke-linecap='round'><path d='M8 8 l3 2' stroke='#ff7eb6'/><path d='M28 12 l-2 3' stroke='#7ad3ff'/><path d='M14 30 l3 -1' stroke='#ffd166'/><path d='M32 32 l2 2' stroke='#9be37a'/></g>`,
    `<g stroke-width='2.4' stroke-linecap='round' stroke-opacity='.85'><path d='M9 26 l3 -2' stroke='#fff'/><path d='M28 8 l2 3' stroke='#ff9ccf'/><path d='M30 30 l-3 1' stroke='#fff3a0'/></g>`],
};

/**
 * Variáveis CSS de um item (servem tanto para a página inteira quanto para a
 * miniatura na loja: a variável mais próxima vence). Sempre o conjunto
 * COMPLETO da categoria, para trocar de item não deixar sobra do anterior.
 */
const urlCompleta = (u) => (typeof document === "undefined" ? u : new URL(u, document.baseURI).href);

export function varsDoItem(item) {
  if (!item) return {};
  switch (item.cat) {
    case "tabuleiro": {
      const t = TEXTURAS[item.textura];
      return {
        "--casa-clara": item.clara, "--casa-escura": item.escura,
        "--casa-tex-clara": t ? svgUrl(t[0]) : "none", "--casa-tex-escura": t ? svgUrl(t[1]) : "none",
        // endereço completo: url() relativo em variável CSS seria lido a partir de css/
        "--tab-imagem": item.imagem ? `url('${urlCompleta(item.imagem)}')` : "none", // aspas simples: vai também em style="…"
      };
    }
    case "pecas": {
      const corpo = (lado) => (item.padrao ? `url(#e-${lado}-${item.id})` : `url(#g-${lado}-${item.id})`);
      return {
        "--pc-brancas": corpo("brancas"), "--pc-pretas": corpo("pretas"),
        // pé sempre liso (cor do lado): com estampa, é ele que diz de quem é a peça
        "--pc-pe-brancas": `url(#g-brancas-${item.id})`, "--pc-pe-pretas": `url(#g-pretas-${item.id})`,
        "--pc-joia-brancas": `url(#g-joia-brancas-${item.id})`, "--pc-joia-pretas": `url(#g-joia-pretas-${item.id})`,
      };
    }
    case "arena": return {
      "--ceu-a": item.ceu[0], "--ceu-b": item.ceu[1], "--ceu-c": item.ceu[2], "--ceu-d": item.ceu[3], "--ceu-e": item.ceu[4],
      "--monte": item.monte, "--chao-a": item.chao[0], "--chao-b": item.chao[1],
      "--lua-a": item.lua[0], "--lua-b": item.lua[1], "--lua-c": item.lua[2],
    };
    default: return {};
  }
}

export function estiloDoItem(item) {
  return Object.entries(varsDoItem(item)).map(([k, v]) => `${k}:${v}`).join(";");
}

/** Aplica tabuleiro, peças e arena equipados na página toda. */
export function aplicarVisual() {
  if (typeof document === "undefined") return; // testes no Node
  instalarGradientes();
  const raiz = document.documentElement.style;
  for (const cat of ["tabuleiro", "pecas", "arena"]) {
    for (const [k, v] of Object.entries(varsDoItem(equipado(cat)))) raiz.setProperty(k, v);
  }
  definirEstiloPecas(estiloDoItemPecas(equipado("pecas")));
  // tabuleiro com foto: as casas ficam transparentes e a foto aparece por baixo
  document.documentElement.classList.toggle("tab-com-imagem", !!equipado("tabuleiro").imagem);
  // tabuleiro e tela inicial redesenham as peças com o enfeite novo
  document.dispatchEvent(new Event("visual-mudou"));
}
