/**
 * main.js — Ponto de entrada: splash, tela inicial, navegação entre telas e
 * orquestração das sessões (local, bot e online).
 */
import { CONFIG } from "./config.js";
import { instalarDefsPecas, svgPeca } from "./ui/pecas.js";
import { tocar, alternarMudo, estaMudo } from "./ui/som.js";
import { toast } from "./ui/toast.js";
import { abrirModal, mostrarCarregando } from "./ui/modal.js";
import { seletorVariante, ativarSeletorVariante } from "./ui/seletorVariante.js";
import { PartidaLocal } from "./jogo/partidaLocal.js";
import { obterRegras } from "./regras/index.js";
import { niveisDoBot } from "./jogo/botGenerico.js";
import { TelaLobby } from "./lobby/telaLobby.js";
import { reservarSala, obterSala, normalizarCodigo } from "./lobby/lobby.js";
import { obterBanco } from "./rede/banco.js";
import { conectarAoHost } from "./rede/conexao.js";
import { HostSala } from "./sala/hostSala.js";
import { ClienteSala } from "./sala/clienteSala.js";
import { meuId } from "./sala/identidade.js";
import { PartidaOnline } from "./jogo/partidaOnline.js";
import { mesasAgora } from "./sala/botsMesa.js";
import { TelaRanqueada } from "./lobby/telaRanqueada.js";
import { TEMPO_RANQUEADA, eloDe } from "./perfil/elos.js";
import { aplicarVisual, moedasAtuais } from "./perfil/perfil.js";
import { iniciarPerfilUI } from "./ui/telaPerfil.js";
import { iniciarNuvem } from "./perfil/nuvem.js";
import { iniciarDesempenho } from "./ui/desempenho.js";

const $ = (s) => document.querySelector(s);

/* ---------------------------------------------------------------- armazenamento seguro */
// localStorage pode lançar erro (modo privado, cota, políticas): sempre com try/catch.
const armazenamento = {
  ler(chave, padrao = "") { try { return localStorage.getItem(chave) ?? padrao; } catch { return padrao; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, valor); } catch { /* segue sem salvar */ } },
};

/* ---------------------------------------------------------------- intro */
/**
 * Vídeo de abertura do estúdio. Toca toda vez que o app/site abre, direto.
 * Celular em pé usa o vídeo vertical; o resto, o horizontal.
 * Tenta sempre COM SOM. Alguns navegadores só liberam som depois do primeiro
 * toque na página: aí o vídeo começa mudo mesmo assim e o som entra no
 * primeiro toque (sem pular). Fora isso, um toque pula.
 * Se o vídeo não carregar, segue direto para o splash.
 * @returns {Promise<void>} resolve quando a intro some
 */
function rodarIntro() {
  const caixa = $("#intro-video");
  const video = caixa?.querySelector("video");
  if (!video) return Promise.resolve();
  const emPe = innerHeight > innerWidth;
  video.src = emPe ? video.dataset.vertical : video.dataset.horizontal;
  // preenche a tela quando o formato é parecido; senão mostra inteiro (sem cortar o logo)
  const ajustar = () => {
    const vw = video.videoWidth || (emPe ? 9 : 16), vh = video.videoHeight || (emPe ? 16 : 9);
    const razao = (innerWidth / innerHeight) / (vw / vh);
    caixa.classList.toggle("cobrir", razao > 0.88 && razao < 1.12);
  };
  ajustar();
  video.addEventListener("loadedmetadata", ajustar, { once: true });

  return new Promise((ok) => {
    let saiu = false, semSom = false;
    const sair = () => {
      if (saiu) return;
      saiu = true;
      clearTimeout(garantia);
      caixa.classList.add("saindo");
      ok(); // o splash já começa por baixo enquanto o vídeo esmaece
      setTimeout(() => { video.pause(); caixa.remove(); }, 600);
    };
    // se algo travar (rede lenta, codec), não prende ninguém na tela preta
    let garantia = setTimeout(sair, 6000);
    video.addEventListener("playing", () => {
      caixa.classList.add("tocando");
      clearTimeout(garantia);
      garantia = setTimeout(sair, ((video.duration || 6) + 1.5) * 1000);
    }, { once: true });
    video.addEventListener("ended", sair);
    video.addEventListener("error", sair);
    caixa.addEventListener("pointerdown", () => {
      if (!semSom) return sair();
      // começou mudo por bloqueio do navegador: o 1º toque liga o som
      semSom = false;
      video.muted = false;
      caixa.classList.remove("sem-som");
      video.play().catch(() => {});
    });
    video.muted = estaMudo();
    video.play().catch(() => {
      // som bloqueado até o primeiro toque: começa mudo, sem esperar
      semSom = !estaMudo();
      caixa.classList.toggle("sem-som", semSom);
      video.muted = true;
      video.play().catch(sair);
    });
  });
}

/* ---------------------------------------------------------------- splash */
function rodarSplash() {
  $("#splash").classList.remove("espera");
  const splash = $("#splash");
  // Peças que pulam em sequência
  $("#splash-pecas").innerHTML = ["r", "n", "b", "q", "k", "b", "n", "r"]
    .map((t, i) => `<span class="splash-peca peca-estatica ${i % 2 ? "pretas" : "brancas"}" style="--i:${i}">${svgPeca(t)}</span>`)
    .join("");
  // Letras do título entram uma a uma
  const titulo = $("#splash-titulo");
  titulo.innerHTML = [...titulo.textContent].map((l, i) => `<span style="--i:${i}">${l}</span>`).join("");

  let saiu = false;
  const sair = () => {
    if (saiu) return;
    saiu = true;
    splash.classList.add("saindo");
    setTimeout(() => splash.remove(), 700);
    document.body.classList.add("pronto");
  };
  splash.addEventListener("pointerdown", sair);
  setTimeout(sair, 2900);
}

/* ---------------------------------------------------------------- telas */
function mostrarTela(id) {
  document.querySelectorAll(".tela").forEach((t) => t.classList.toggle("ativa", t.id === id));
  window.scrollTo({ top: 0 });
}

/* ---------------------------------------------------------------- tela inicial */
function montarInicio() {
  const pecasDoInicio = () => {
    $("#logo-icone").innerHTML = svgPeca("n");
    document.querySelectorAll("[data-peca]").forEach((el) => { el.innerHTML = svgPeca(el.dataset.peca); });
  };
  pecasDoInicio();
  document.addEventListener("visual-mudou", pecasDoInicio); // estilo de peças trocado na loja

  // Peças flutuando ao fundo
  const tipos = ["p", "n", "b", "r", "q", "k"];
  $("#flutuantes").innerHTML = Array.from({ length: 14 }, (_, i) => {
    const t = tipos[i % tipos.length];
    const s = `left:${(i * 37) % 100}%;--dur:${14 + (i % 5) * 3}s;--atraso:-${i * 1.7}s;--tam:${40 + (i % 4) * 22}px`;
    return `<span class="flutuante peca-estatica ${i % 2 ? "pretas" : "brancas"}" style="${s}">${svgPeca(t)}</span>`;
  }).join("");

  // Apelido salvo no navegador
  const apelido = $("#apelido");
  apelido.value = armazenamento.ler("xadrez.apelido");
  apelido.addEventListener("input", () => armazenamento.gravar("xadrez.apelido", apelido.value.trim()));

  $("#modo-local").addEventListener("click", configurarLocal);
  $("#modo-bot").addEventListener("click", configurarBot);
  $("#modo-online").addEventListener("click", abrirLobby);
  $("#modo-ranqueada").addEventListener("click", () => abrirRanqueada());
  $("#btn-logo").addEventListener("click", voltarInicio);

  const mudo = $("#btn-mudo");
  const icone = () => { mudo.textContent = estaMudo() ? "🔇" : "🔊"; };
  icone();
  mudo.addEventListener("click", () => { alternarMudo(); icone(); tocar("pop"); });
}

/* ---------------------------------------------------------------- partida local */
let partida = null;
// Só para testes automáticos (index.html?debug): expõe a partida atual no console.
if (new URLSearchParams(location.search).has("debug")) Object.defineProperty(globalThis, "__chessnr", { get: () => ({ partida, online }) });

function lerVariante(raiz) {
  const v = raiz.querySelector("input[name=variante]:checked")?.value || CONFIG.VARIANTE_PADRAO;
  armazenamento.gravar("xadrez.variante", v);
  return v;
}

async function configurarLocal() {
  tocar("pop");
  const apelido = $("#apelido").value.trim() || "Jogador 1";
  const tempoSalvo = armazenamento.ler("xadrez.tempoLocal", CONFIG.TEMPO_PADRAO);
  const chips = CONFIG.CONTROLES_TEMPO.map((t) => `
    <label class="chip"><input type="radio" name="tempo" value="${t}" ${t === tempoSalvo ? "checked" : ""}/>
    <span>${t === "livre" ? "∞ Livre" : t}</span></label>`).join("");

  const escolha = await abrirModal({
    titulo: "Partida local",
    classe: "modal-config",
    conteudo: `
      <div class="campo-duplo">
        <label class="campo"><span><i class="bolinha brancas"></i>Brancas</span><input id="nome-brancas" maxlength="20" /></label>
        <label class="campo"><span><i class="bolinha pretas"></i>Pretas</span><input id="nome-pretas" maxlength="20" /></label>
      </div>
      ${seletorVariante("local", armazenamento.ler("xadrez.variante", CONFIG.VARIANTE_PADRAO))}
      <p class="rotulo">Controle de tempo</p>
      <div class="chips">${chips}</div>
      <label class="interruptor"><input type="checkbox" id="girar-auto" ${armazenamento.ler("xadrez.girarAuto") === "1" ? "checked" : ""}/>
        <i></i><span>Girar o tabuleiro para quem vai jogar</span></label>`,
    botoes: [
      { texto: "Cancelar", valor: null, classe: "secundario" },
      {
        texto: "Começar!", classe: "primario",
        valor: (raiz) => ({
          brancas: raiz.querySelector("#nome-brancas").value.trim() || apelido,
          pretas: raiz.querySelector("#nome-pretas").value.trim() || "Convidado",
          tempo: raiz.querySelector("input[name=tempo]:checked")?.value || CONFIG.TEMPO_PADRAO,
          girarAuto: raiz.querySelector("#girar-auto").checked,
          variante: lerVariante(raiz),
        }),
      },
    ],
    aoAbrir: (raiz) => {
      ativarSeletorVariante(raiz);
      raiz.querySelector("#nome-brancas").value = apelido;
      raiz.querySelector("#nome-pretas").value = "Convidado";
    },
  });
  if (!escolha) return;

  armazenamento.gravar("xadrez.tempoLocal", escolha.tempo);
  armazenamento.gravar("xadrez.girarAuto", escolha.girarAuto ? "1" : "0");

  mostrarTela("tela-partida");
  partida?.parar();
  partida = new PartidaLocal({
    tela: $("#tela-partida"),
    tempo: escolha.tempo,
    nomes: { brancas: escolha.brancas, pretas: escolha.pretas },
    girarAuto: escolha.girarAuto,
    variante: escolha.variante,
    aoSair: voltarInicio,
  });
}

/* ---------------------------------------------------------------- contra o bot */
const ROSTO_NIVEL = { facil: ["🐣", "aprendendo"], medio: ["🙂", "casual"], dificil: ["😈", "desafiador"], mestre: ["🧠", "pensa fundo"] };

async function configurarBot() {
  tocar("pop");
  const apelido = $("#apelido").value.trim() || "Você";
  const regras = obterRegras(CONFIG.VARIANTE_PADRAO);
  const niveis = niveisDoBot(regras);
  const nivelSalvo = armazenamento.ler("xadrez.botNivel", "medio");
  const corSalva = armazenamento.ler("xadrez.botCor", "brancas");
  const tempoSalvo = armazenamento.ler("xadrez.botTempo", "livre");

  const chipsNivel = niveis.map((n) => {
    const [rosto, desc] = ROSTO_NIVEL[n.id] || ["🤖", ""];
    return `<label class="chip chip-nivel"><input type="radio" name="nivel" value="${n.id}" ${n.id === nivelSalvo ? "checked" : ""}/>
      <span><em>${rosto}</em>${n.nome}<small>${desc}</small></span></label>`;
  }).join("");
  const chipsCor = [["brancas", "♔ Brancas"], ["pretas", "♚ Pretas"], ["sorteio", "🎲 Sorteio"]].map(([v, t]) => `
    <label class="chip"><input type="radio" name="cor" value="${v}" ${v === corSalva ? "checked" : ""}/><span>${t}</span></label>`).join("");
  const chipsTempo = CONFIG.CONTROLES_TEMPO.map((t) => `
    <label class="chip"><input type="radio" name="tempo" value="${t}" ${t === tempoSalvo ? "checked" : ""}/>
    <span>${t === "livre" ? "∞ Livre" : t}</span></label>`).join("");

  const escolha = await abrirModal({
    titulo: "Desafiar o bot 🤖",
    classe: "modal-config",
    conteudo: `
      ${seletorVariante("bot", armazenamento.ler("xadrez.variante", CONFIG.VARIANTE_PADRAO))}
      <p class="rotulo">Nível</p><div class="chips">${chipsNivel}</div>
      <p class="rotulo">Você joga de</p><div class="chips">${chipsCor}</div>
      <p class="rotulo">Controle de tempo</p><div class="chips">${chipsTempo}</div>`,
    botoes: [
      { texto: "Cancelar", valor: null, classe: "secundario" },
      {
        texto: "Jogar!", classe: "primario",
        valor: (raiz) => ({
          nivel: raiz.querySelector("input[name=nivel]:checked")?.value || niveis[0].id,
          cor: raiz.querySelector("input[name=cor]:checked")?.value || "brancas",
          tempo: raiz.querySelector("input[name=tempo]:checked")?.value || "livre",
          variante: lerVariante(raiz),
        }),
      },
    ],
    aoAbrir: ativarSeletorVariante,
  });
  if (!escolha) return;
  armazenamento.gravar("xadrez.botNivel", escolha.nivel);
  armazenamento.gravar("xadrez.botCor", escolha.cor);
  armazenamento.gravar("xadrez.botTempo", escolha.tempo);

  const corHumano = escolha.cor === "sorteio" ? (Math.random() < 0.5 ? "brancas" : "pretas") : escolha.cor;
  const corBot = corHumano === "brancas" ? "pretas" : "brancas";
  if (escolha.cor === "sorteio") toast(`Sorteio: você joga de ${corHumano}!`, "info");
  const nomeNivel = niveis.find((n) => n.id === escolha.nivel)?.nome || "";

  mostrarTela("tela-partida");
  partida?.parar();
  partida = new PartidaLocal({
    tela: $("#tela-partida"),
    tempo: escolha.tempo,
    nomes: { [corHumano]: apelido, [corBot]: `Bot · ${nomeNivel}` },
    bot: { cor: corBot, nivel: escolha.nivel, nome: nomeNivel },
    variante: escolha.variante,
    aoSair: voltarInicio,
  });
}

/* ---------------------------------------------------------------- online */
let lobby = null;
let online = null; // PartidaOnline atual

const apelidoAtual = () => $("#apelido").value.trim() || "Anônimo";

function abrirLobby() {
  tocar("pop");
  partida?.parar();
  partida = null;
  lobby ||= new TelaLobby({
    tela: $("#tela-lobby"),
    apelido: apelidoAtual,
    aoEntrar: entrarSalaOnline,
    aoCriar: criarSalaOnline,
    aoVoltar: voltarInicio,
    aoJogarBot: jogarMesaBot,
  });
  mostrarTela("tela-lobby");
  lobby.abrir();
}

function abrirSala(cliente, host) {
  lobby?.fechar();
  mostrarTela("tela-partida");
  online = new PartidaOnline({
    tela: $("#tela-partida"),
    cliente,
    host,
    aoSair: () => { online = null; abrirLobby(); },
  });
}

/**
 * Mesa com alguém esperando (bot): vira uma sala pública de verdade com este
 * aparelho de host e o bot sentado; quem aparecer na fila assume a vez dele.
 */
function jogarMesaBot(slot) {
  const perfil = mesasAgora().find((m) => m.slot === slot);
  if (!perfil) return;
  criarSalaOnline({
    nome: perfil.nomeMesa, variante: perfil.variante, tempo: perfil.tempo, privada: false,
    vagasFila: CONFIG.VAGAS_FILA, permiteEspectadores: true, rotacao: CONFIG.ROTACAO, aposta: 0,
  }, perfil);
}

/** Host: reserva um código, liga o HostSala e entra na própria sala (sentado de brancas). */
async function criarSalaOnline(config, bot = null) {
  const espera = mostrarCarregando(bot ? `Sentando na ${bot.nomeMesa}…` : "Criando sala…");
  try {
    const banco = await obterBanco();
    const agora = banco.agora();
    const codigo = await reservarSala(banco, {
      nome: config.nome, hostName: apelidoAtual(), privada: config.privada, status: "aguardando", aposta: config.aposta || 0,
      criadaEm: agora, ultimoSinal: agora,
    });
    espera.texto("Abrindo conexões (P2P + plano B)…");
    const host = new HostSala({ banco, salaId: codigo, config, meuId: meuId(), meuNome: apelidoAtual(), criadaEm: agora, bot });
    const transporte = await host.iniciar();
    const cliente = new ClienteSala({ transporte, meuId: meuId(), meuNome: apelidoAtual(), saldo: moedasAtuais });
    await cliente.iniciar();
    cliente.sentar(bot ? undefined : "brancas"); // com bot, fica com o assento que sobrou
    espera.fechar();
    abrirSala(cliente, host);
    if (bot) toast(`Você sentou na ${bot.nomeMesa}. Boa partida! ♟`, "sucesso", 4000);
    else toast(`Sala criada! Código ${codigo}${config.aposta ? ` · aposta de ${config.aposta} 🪙` : ""}`, "sucesso", 5000);
    if (!host.hostPeerId) toast("PeerJS indisponível: todos vão jogar pelo plano B (relay)", "alerta", 5000);
  } catch (e) {
    espera.fechar();
    console.error(e);
    toast(`Não foi possível criar a sala: ${e.message}`, "erro", 6000);
  }
}

/** Participante: lê a sala no lobby, conecta ao host (P2P ou plano B) e entra. */
async function entrarSalaOnline(codigoBruto, intencao = "auto") {
  const codigo = normalizarCodigo(codigoBruto);
  const espera = mostrarCarregando(`Procurando a sala ${codigo}…`);
  let cliente = null;
  try {
    const banco = await obterBanco();
    const sala = await obterSala(banco, codigo);
    if (!sala) throw new Error("Sala não encontrada. Confira o código.");
    if (!sala.ativa) throw new Error("Essa sala parece abandonada (o host sumiu).");
    // Sala com aposta e sem fichas: entra só para assistir.
    if (sala.aposta > moedasAtuais() && intencao !== "assistir") {
      toast(`Esta sala aposta 🪙 ${sala.aposta} fichas e você tem ${moedasAtuais()}: entrando para assistir`, "alerta", 5000);
      intencao = "assistir";
    }
    espera.texto("Conectando direto ao host (P2P)…");
    const transporte = await conectarAoHost({
      banco, salaId: codigo, hostPeerId: sala.hostPeerId, meuId: meuId(),
      aoTentarRelay: () => espera.texto("P2P não rolou — conectando pelo servidor (plano B)…"),
    });
    cliente = new ClienteSala({ transporte, meuId: meuId(), meuNome: apelidoAtual(), saldo: moedasAtuais });
    await cliente.iniciar();
    const e = cliente.estado;
    // Assento livre só vale se ninguém espera na fila (senão seria furar a fila).
    const livre = (!e.mesa.brancas || !e.mesa.pretas) && !e.fila.length && !e.chamada;
    const jaTenhoLugar = cliente.minhaCor || cliente.minhaPosicaoFila;
    if (!jaTenhoLugar) {
      if (intencao === "fila") cliente.entrarFila(); // o host senta direto se der
      else if (intencao !== "assistir" && livre) cliente.sentar();
      else if (intencao === "sentar") toast("A mesa encheu — entre na fila para jogar 🎫", "alerta");
    }
    espera.fechar();
    abrirSala(cliente, null);
    // sem aviso de "conectado": o selo no topo (P2P / Servidor) já mostra como ligou
  } catch (e) {
    espera.fechar();
    cliente?.sair();
    console.error(e);
    toast(e.message, "erro", 6000);
  }
}

/* ---------------------------------------------------------------- ranqueada */
let telaRanq = null;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
/** Ranqueada: P2P tem pouco tempo para abrir; se demorar, vai pelo relay (o jogo começa do mesmo jeito). */
const P2P_RANQUEADA_MS = 4000;

function abrirRanqueada(o = {}) {
  tocar("pop");
  partida?.parar();
  partida = null;
  lobby?.fechar();
  telaRanq ||= new TelaRanqueada({
    tela: $("#tela-ranqueada"),
    apelido: apelidoAtual,
    aoVoltar: voltarInicio,
    aoAchar: iniciarRanqueada,
  });
  mostrarTela("tela-ranqueada");
  telaRanq.abrir(o);
}

/** Abre a partida ranqueada do par que a busca achou. true = abriu. */
async function iniciarRanqueada(par, { variante, eu, vitrine }) {
  try {
    const banco = await obterBanco();
    if (par.papel === "cliente") await entrarRanqueada(banco, par, variante, eu, vitrine);
    else await hospedarRanqueada(banco, par, variante, eu, vitrine);
    return true;
  } catch (e) {
    console.warn("[ranqueada]", e);
    toast(`${e.message} Procurando outro adversário…`, "alerta", 4000);
    return false;
  }
}

/** Nível de quem vem da mesa: acompanha o elo de quem procura. */
function nivelDaMesa(variante, trofeus) {
  const niveis = niveisDoBot(obterRegras(variante === "tps" ? "classico" : variante)).map((n) => n.id).filter((n) => n !== "mestre");
  const frac = Math.min(1, eloDe(trofeus).indice / 6);
  const nivel = niveis[Math.min(niveis.length - 1, Math.round(frac * (niveis.length - 1)))] || "medio";
  const tiro = ["facil", "medio", "dificil"][Math.min(2, Math.round(frac * 2))];
  return { nivel, tiro };
}

/** Host da ranqueada: reserva o código combinado na busca, liga o HostSala e senta na cor sorteada. */
async function hospedarRanqueada(banco, par, variante, eu, vitrine) {
  const adv = par.adv;
  const corAdv = par.cor === "brancas" ? "pretas" : "brancas";
  const tempo = TEMPO_RANQUEADA[variante] || "10+0";
  const config = {
    nome: "Ranqueada", variante, tempo, privada: true, vagasFila: 0, permiteEspectadores: false,
    rotacao: CONFIG.ROTACAO, aposta: 0,
    ranqueada: {
      jogadores: {
        [eu.id]: { nome: eu.nome, trofeus: eu.trofeus, seq: eu.seq, cor: par.cor },
        [adv.id]: { nome: adv.nome, trofeus: adv.trofeus, seq: adv.seq, cor: corAdv },
      },
    },
  };
  const agora = banco.agora();
  const resumo = { nome: config.nome, hostName: eu.nome, privada: true, status: "aguardando", aposta: 0, criadaEm: agora, ultimoSinal: agora };
  let codigo = par.codigo;
  if (codigo) {
    const r = await banco.transacao(`rooms/${codigo}`, (atual) => (atual === null ? resumo : undefined));
    if (!r.confirmada) throw new Error("A sala combinada não abriu.");
  } else {
    codigo = await reservarSala(banco, resumo);
  }
  const bot = par.bot ? { slot: "rq", id: adv.id, nome: adv.nome, nomeMesa: "Ranqueada", variante, tempo, ate: Infinity, ...nivelDaMesa(variante, eu.trofeus) } : null;
  // Contra alguém da mesa ninguém conecta de fora: sem PeerJS a sala abre na hora.
  const rede = par.bot ? { soRelay: true } : { timeoutP2P: P2P_RANQUEADA_MS };
  const host = new HostSala({ banco, salaId: codigo, config, meuId: eu.id, meuNome: eu.nome, criadaEm: agora, bot, rede });
  let cliente = null;
  try {
    const transporte = await host.iniciar();
    cliente = new ClienteSala({ transporte, meuId: eu.id, meuNome: eu.nome, saldo: moedasAtuais });
    await cliente.iniciar();
    cliente.sentar(par.cor);
    // Gente de verdade: espera o adversário sentar (a partida começa sozinha quando os dois estão na mesa).
    const limite = Date.now() + 25000;
    while (!host.motor && Date.now() < limite) await esperar(250);
    if (!host.motor) throw new Error(`${adv.nome} não conectou.`);
  } catch (e) {
    cliente?.sair();
    await host.encerrar().catch(() => {});
    throw e;
  }
  await vitrine;
  abrirSalaRanqueada(cliente, host);
}

/** Cliente da ranqueada: espera a sala do par abrir, conecta e senta na cor sorteada. */
async function entrarRanqueada(banco, par, variante, eu, vitrine) {
  const limite = Date.now() + 20000;
  let sala = null;
  while (Date.now() < limite) {
    sala = await obterSala(banco, par.codigo).catch(() => null);
    if (sala?.ativa && sala.jogadores !== undefined) break; // o host já publicou o resumo completo
    sala = null;
    await esperar(250);
  }
  if (!sala) throw new Error(`${par.adv.nome} não abriu a partida.`);
  const transporte = await conectarAoHost({ banco, salaId: par.codigo, hostPeerId: sala.hostPeerId, meuId: eu.id, timeoutP2P: P2P_RANQUEADA_MS });
  const cliente = new ClienteSala({ transporte, meuId: eu.id, meuNome: eu.nome, saldo: moedasAtuais });
  try {
    await cliente.iniciar();
    cliente.sentar(par.cor);
  } catch (e) {
    cliente.sair();
    throw e;
  }
  await vitrine;
  abrirSalaRanqueada(cliente, null);
}

function abrirSalaRanqueada(cliente, host) {
  telaRanq?.fechar();
  mostrarTela("tela-partida");
  online = new PartidaOnline({
    tela: $("#tela-partida"),
    cliente,
    host,
    aoSair: (o = {}) => { online = null; abrirRanqueada({ procurar: Boolean(o.procurar) }); },
  });
}

function voltarInicio() {
  partida?.parar();
  partida = null;
  lobby?.fechar();
  telaRanq?.fechar();
  if (online) { const o = online; online = null; o.aoSair = null; o.sair(); }
  mostrarTela("tela-inicio");
}

/* ---------------------------------------------------------------- app Android */
/**
 * No APK (Capacitor), o botão "voltar" do Android fecha o que estiver por cima
 * (janela, perfil, menu), abre o menu de pausa na partida, volta do lobby ao
 * início e, no início, minimiza o app. No navegador nada disso existe.
 */
function ligarVoltarAndroid() {
  const App = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.App;
  if (!App) return;
  document.body.classList.add("app-nativo");
  const esc = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  App.addListener("backButton", () => {
    if (document.body.classList.contains("em-tiroteio")) return; // no meio do tiroteio o voltar não faz nada
    if (document.querySelector(".modal-fundo")) return esc();
    if (document.body.classList.contains("com-perfil")) return document.querySelector(".perfil-fechar")?.click();
    const pausa = $("#btn-pausa");
    if (pausa?.getAttribute("aria-expanded") === "true") return esc();
    const tela = document.querySelector(".tela.ativa")?.id;
    if (tela === "tela-partida") {
      if (pausa && getComputedStyle(pausa).display !== "none") pausa.click();
      else $("#btn-sair")?.click();
      return;
    }
    if (tela === "tela-lobby" || tela === "tela-ranqueada") return voltarInicio();
    App.minimizeApp();
  });
}

/* ---------------------------------------------------------------- início */
ligarVoltarAndroid();
instalarDefsPecas();
aplicarVisual(); // tabuleiro, peças e arena que o jogador equipou na loja
montarInicio();
iniciarPerfilUI({ apelido: () => $("#apelido").value.trim() });
iniciarNuvem(); // quem já entrou com o Google reconecta sozinho e sincroniza o perfil
iniciarDesempenho(); // modo leve automático para celulares mais fracos
rodarIntro().then(() => {
  rodarSplash();
  // Link de convite: index.html?sala=ABC123 entra direto na sala.
  const salaDoLink = new URLSearchParams(location.search).get("sala");
  if (salaDoLink) setTimeout(() => entrarSalaOnline(salaDoLink, "auto"), 1200);
});
