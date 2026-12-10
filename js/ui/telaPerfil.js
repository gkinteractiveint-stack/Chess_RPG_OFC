/**
 * telaPerfil.js — Interface do perfil do jogador e da lojinha:
 *   iniciarPerfilUI()       liga a carteira do topo (avatar + moedas)
 *   abrirPerfil(aba)        painel em tela cheia com as abas Perfil / Loja
 *   htmlRecompensa(r)       bloco "+35 🪙" para a janela de fim de partida
 *   animarRecompensa(raiz)  conta as moedas e faz elas voarem até a carteira
 * Os dados vêm de perfil.js; aqui só desenha e repassa cliques.
 */
import { CATEGORIAS, ITENS, ITEM } from "../perfil/catalogo.js";
import {
  obterPerfil, aoMudarPerfil, comprar, equipar, estiloDoItem, equipado,
  avatarHtml, fotoDoPerfil, definirFoto, removerFoto,
} from "../perfil/perfil.js";
import { escolherFoto } from "./recorteFoto.js";
import { estadoNuvem, aoMudarNuvem, entrarComGoogle, sairDaConta } from "../perfil/nuvem.js";
import { svgPeca, estiloDoItemPecas } from "./pecas.js";
import { cenaHtml } from "./cenas.js";
import { modoGraficos, definirModoGraficos } from "./desempenho.js";
import { tocar } from "./som.js";
import { toast } from "./toast.js";
import { cartaoElo, abrirElos, linhaHistRanq } from "./ranqueadaUI.js";
import { obterRegras } from "../regras/index.js";

const nomeModo = (id) => { try { return obterRegras(id).info.nome; } catch { return id || ""; } };

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NOME_NIVEL = { facil: "🐣 Fácil", medio: "🙂 Médio", dificil: "😈 Difícil", mestre: "🧠 Mestre" };
const fmt = (n) => n.toLocaleString("pt-BR");

let lerApelido = () => "Jogador";

/** "G" colorido do botão oficial de login do Google. */
const LOGO_GOOGLE = `<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

/* ================================================================ topo + início */

/**
 * @param {object} o
 * @param {() => string} o.apelido  lê o apelido atual (campo da tela inicial)
 */
export function iniciarPerfilUI({ apelido }) {
  lerApelido = apelido;
  let moedasAntes = obterPerfil().moedas;
  const pintar = (p) => {
    const carteira = $("#btn-perfil");
    const av = $(".carteira-avatar", carteira);
    av.innerHTML = avatarHtml();
    av.classList.toggle("com-foto", equipado("avatar").foto === true);
    $(".carteira-moedas b", carteira).textContent = fmt(p.moedas);
    if (p.moedas !== moedasAntes) {
      carteira.classList.remove("ganhou", "gastou"); void carteira.offsetWidth;
      carteira.classList.add(p.moedas > moedasAntes ? "ganhou" : "gastou");
      moedasAntes = p.moedas;
    }
  };
  pintar(obterPerfil());
  aoMudarPerfil(pintar);
  $("#btn-perfil").addEventListener("click", () => { tocar("pop"); abrirPerfil("perfil"); });
}

/* ================================================================ painel */

let painel = null;

/** Abre o painel do perfil ("perfil") ou da loja ("loja"). */
export function abrirPerfil(aba = "perfil") {
  if (painel) { painel.trocar(aba); return; }
  painel = new PainelPerfil(aba);
}

class PainelPerfil {
  constructor(aba) {
    this.cat = "tabuleiro";
    const el = document.createElement("div");
    el.className = "perfil-fundo";
    el.innerHTML = `
      <div class="perfil-painel" role="dialog" aria-label="Perfil e loja">
        <header class="perfil-cabeca">
          <button class="botao-icone perfil-fechar" aria-label="Fechar">✕</button>
          <nav class="perfil-abas">
            <button data-aba="perfil">👤 Perfil</button>
            <button data-aba="loja">🛒 Lojinha</button>
          </nav>
          <div class="perfil-saldo" title="Suas moedas">🪙 <b></b></div>
        </header>
        <div class="perfil-corpo"></div>
      </div>`;
    this.el = el;
    this.corpo = $(".perfil-corpo", el);
    $(".perfil-fechar", el).onclick = () => this.fechar();
    el.addEventListener("pointerdown", (e) => { if (e.target === el) this.fechar(); });
    el.querySelectorAll(".perfil-abas button").forEach((b) => { b.onclick = () => { tocar("pop"); this.trocar(b.dataset.aba); }; });
    this.teclado = (e) => { if (e.key === "Escape") this.fechar(); };
    document.addEventListener("keydown", this.teclado);
    const semPerfil = aoMudarPerfil(() => this.pintarSaldo());
    const semNuvem = aoMudarNuvem(() => this.pintarNuvem());
    this.cancelar = () => { semPerfil(); semNuvem(); };
    document.body.appendChild(el);
    document.body.classList.add("com-perfil");
    this.trocar(aba);
  }

  pintarSaldo() { $(".perfil-saldo b", this.el).textContent = fmt(obterPerfil().moedas); }

  trocar(aba) {
    this.aba = aba;
    this.el.querySelectorAll(".perfil-abas button").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === aba));
    this.pintarSaldo();
    if (aba === "loja") this.desenharLoja(); else this.desenharPerfil();
    this.corpo.scrollTop = 0;
  }

  fechar() {
    this.cancelar();
    document.removeEventListener("keydown", this.teclado);
    this.el.classList.add("saindo");
    document.body.classList.remove("com-perfil");
    setTimeout(() => this.el.remove(), 260);
    painel = null;
  }

  /* -------------------------------------------------------------- perfil */
  desenharPerfil() {
    const p = obterPerfil(), s = p.stats;
    const taxa = s.partidas ? Math.round((s.vitorias / s.partidas) * 100) : 0;
    const desde = new Date(p.criadoEm).toLocaleDateString("pt-BR");
    const niveis = ["facil", "medio", "dificil", "mestre"].map((n) => {
      const x = s.bot[n] || { v: 0, d: 0, e: 0 };
      return `<tr><td>${NOME_NIVEL[n]}</td><td class="v">${x.v}</td><td class="d">${x.d}</td><td class="e">${x.e}</td></tr>`;
    }).join("");
    const hist = p.historico.length ? p.historico.map((h) => `
      <li class="hist-${h.resultado}">
        <span class="hist-marca">${h.resultado === "vitoria" ? "V" : h.resultado === "derrota" ? "D" : "E"}</span>
        <span class="hist-info"><b>${h.modo === "bot" ? `Bot ${NOME_NIVEL[h.nivel] || ""}` : `Online${h.adversario ? ` × ${esc(h.adversario)}` : ""}`}</b>
          <small>${esc(h.motivo || "")} · ${new Date(h.data).toLocaleDateString("pt-BR")}</small></span>
        <span class="hist-moedas">${h.moedas < 0 ? "−" + Math.abs(h.moedas) : "+" + h.moedas} 🪙</span>
      </li>`).join("") : `<li class="hist-vazio">Nenhuma partida ainda. Jogue contra o bot ou online para começar sua história!</li>`;

    this.corpo.innerHTML = `
      <section class="perfil-heroi">
        <button class="perfil-avatar${equipado("avatar").foto ? " com-foto" : ""}" title="Trocar avatar">${avatarHtml()}<i>✎</i></button>
        <div class="perfil-nome">
          <h2></h2>
          <button class="perfil-titulo" title="Trocar título">🎖 ${esc(equipado("titulo").nome)}</button>
          <small>Jogando desde ${desde} · ${fmt(p.moedasGanhas)} moedas ganhas no total</small>
        </div>
      </section>

      <section class="perfil-nuvem"></section>

      <section class="perfil-caixa perfil-ranq">
        <h3>🏆 Ranqueada</h3>
        ${cartaoElo(p.ranq)}
        <div class="perfil-ranq-numeros">
          <div><b>${p.ranq.v}</b><small>Vitórias</small></div>
          <div><b>${p.ranq.d}</b><small>Derrotas</small></div>
          <div><b>${p.ranq.e}</b><small>Empates</small></div>
          <div><b>🏅 ${p.ranq.recorde}</b><small>Recorde</small></div>
        </div>
        ${p.ranq.hist.length ? `<ul class="hist-ranq-lista">${p.ranq.hist.slice(0, 5).map((h) => linhaHistRanq(h, nomeModo)).join("")}</ul>` : `<p class="perfil-dica">Nenhuma ranqueada ainda: procure uma partida no card 🏆 Ranqueada da tela inicial.</p>`}
        <button class="ranq-ver-elos" type="button">🏆 Ver todos os elos</button>
      </section>

      <section class="perfil-grade">
        <div class="stat destaque"><div class="anel-caixa"><i class="anel" style="--p:${taxa}"></i><b>${taxa}%</b></div><span>de vitórias</span></div>
        <div class="stat"><b>${s.partidas}</b><span>Partidas</span></div>
        <div class="stat v"><b>${s.vitorias}</b><span>Vitórias</span></div>
        <div class="stat d"><b>${s.derrotas}</b><span>Derrotas</span></div>
        <div class="stat e"><b>${s.empates}</b><span>Empates</span></div>
        <div class="stat"><b>🔥 ${s.seqAtual}</b><span>Sequência atual</span></div>
        <div class="stat"><b>🏅 ${s.seqMelhor}</b><span>Melhor sequência</span></div>
        <div class="stat"><b>♚ ${s.xequeMates}</b><span>Xeque-mates</span></div>
        <div class="stat"><b>⚔ ${s.batalhasV}</b><span>Batalhas vencidas</span></div>
        <div class="stat"><b>🛡 ${s.batalhasD}</b><span>Batalhas perdidas</span></div>
        <div class="stat"><b>👑 ${s.reisDerrubados}</b><span>Reis derrubados</span></div>
      </section>

      <section class="perfil-duas">
        <div class="perfil-caixa">
          <h3>🤖 Contra o bot</h3>
          <table class="perfil-tabela"><tr><th>Nível</th><th>V</th><th>D</th><th>E</th></tr>${niveis}</table>
        </div>
        <div class="perfil-caixa">
          <h3>🌐 Online</h3>
          <div class="perfil-online">
            <div class="v"><b>${s.online.v}</b><span>Vitórias</span></div>
            <div class="d"><b>${s.online.d}</b><span>Derrotas</span></div>
            <div class="e"><b>${s.online.e}</b><span>Empates</span></div>
          </div>
          <p class="perfil-dica">Partidas locais (2 pessoas no mesmo aparelho) não contam para o perfil.</p>
        </div>
      </section>

      <section class="perfil-caixa">
        <h3>📜 Últimas partidas</h3>
        <ul class="perfil-historico">${hist}</ul>
      </section>

      <section class="perfil-caixa perfil-graficos">
        <h3>⚙ Gráficos</h3>
        <div class="chips">
          ${[["auto", "⚡ Automático"], ["leve", "🔋 Leve"], ["bonito", "✨ Bonito"]].map(([v, t]) =>
            `<label class="chip"><input type="radio" name="graficos" value="${v}"${modoGraficos() === v ? " checked" : ""}><span>${t}</span></label>`).join("")}
        </div>
        <p class="perfil-dica">Automático liga o modo leve sozinho se o aparelho começar a travar. Leve tira desfoques e efeitos decorativos para rodar liso em celular mais simples.</p>
      </section>

      <section class="perfil-caixa perfil-loja-chamada">
        <div><h3>🛒 Lojinha</h3><p>Tabuleiros, peças, arenas de batalha, avatares e títulos.</p></div>
        <button class="botao primario" data-ir="loja">Ver a loja</button>
      </section>`;
    $(".perfil-nome h2", this.corpo).textContent = lerApelido() || "Jogador";
    $(".perfil-avatar", this.corpo).onclick = () => { this.cat = "avatar"; this.trocar("loja"); };
    $(".perfil-titulo", this.corpo).onclick = () => { this.cat = "titulo"; this.trocar("loja"); };
    $(".ranq-ver-elos", this.corpo).onclick = () => { tocar("pop"); abrirElos(obterPerfil().ranq.trofeus); };
    $("[data-ir=loja]", this.corpo).onclick = () => { tocar("pop"); this.trocar("loja"); };
    this.corpo.querySelectorAll("input[name=graficos]").forEach((r) => {
      r.onchange = () => { tocar("pop"); definirModoGraficos(r.value); };
    });
    this.pintarNuvem();
  }

  /** Cartão "salvar na nuvem": entrar com Google / conectado / sem internet. */
  pintarNuvem() {
    const caixa = $(".perfil-nuvem", this.corpo);
    if (!caixa) return;
    const n = estadoNuvem();
    caixa.className = `perfil-nuvem ${n.estado}`;
    caixa.hidden = n.estado === "indisponivel";
    const foto = n.foto
      ? `<img class="nuvem-foto" src="${esc(n.foto)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="nuvem-icone" aria-hidden="true">☁</span>`;
    if (n.estado === "visitante") {
      caixa.innerHTML = `
        <span class="nuvem-icone" aria-hidden="true">☁</span>
        <div class="nuvem-texto">
          <h3>Salve seu progresso na nuvem</h3>
          <p>Hoje ele fica só neste aparelho. Entre com o Google para não perder moedas e itens e usar o mesmo perfil no celular, no PC e no app.</p>
        </div>
        <button class="botao-google" data-nuvem="entrar">${LOGO_GOOGLE}<span>Entrar com Google</span></button>`;
    } else if (n.estado === "conectando") {
      caixa.innerHTML = `
        <span class="nuvem-icone girando" aria-hidden="true">↻</span>
        <div class="nuvem-texto"><h3>Conectando à nuvem…</h3><p>Juntando o progresso deste aparelho com a sua conta.</p></div>`;
    } else if (n.estado === "conectado") {
      caixa.innerHTML = `
        ${foto}
        <div class="nuvem-texto">
          <h3><span class="nuvem-ok">✓</span> Progresso salvo na nuvem</h3>
          <p>${n.nome ? `Conta Google de <b>${esc(n.nome)}</b>. ` : ""}Entre com a mesma conta em outro aparelho para continuar de onde parou.</p>
        </div>
        <button class="botao mini secundario" data-nuvem="sair">Sair</button>`;
    } else if (n.estado === "offline") {
      caixa.innerHTML = `
        ${foto}
        <div class="nuvem-texto">
          <h3>☁ Sem conexão com a nuvem</h3>
          <p>Tudo continua salvo neste aparelho e sobe para a sua conta quando a internet voltar.</p>
        </div>`;
    } else caixa.innerHTML = "";

    const entrar = $("[data-nuvem=entrar]", caixa);
    if (entrar) entrar.onclick = async () => {
      tocar("pop");
      const r = await entrarComGoogle();
      if (r.erro) { tocar("erro"); toast(r.erro, "alerta", 5000); }
      else if (r.ok) {
        tocar("compra");
        toast(r.juntou ? "☁ Conectado! O progresso deste aparelho foi somado à sua conta." : "☁ Conectado! Seu progresso agora fica salvo na nuvem.", "sucesso");
        if (this.aba === "perfil") this.desenharPerfil();
      }
    };
    const sair = $("[data-nuvem=sair]", caixa);
    if (sair) sair.onclick = async () => {
      sair.disabled = true;
      await sairDaConta();
      toast("Você saiu da conta. Seu progresso continua guardado nela.", "info");
      if (this.aba === "perfil") this.desenharPerfil();
    };
  }

  /* -------------------------------------------------------------- loja */
  desenharLoja() {
    const p = obterPerfil();
    const abas = CATEGORIAS.map((c) => `<button data-cat="${c.id}" class="${c.id === this.cat ? "ativa" : ""}">${c.icone} ${c.nome}</button>`).join("");
    const itens = ITENS.filter((i) => i.cat === this.cat).map((i) => {
      const tem = p.possui.includes(i.id), usando = equipado(i.cat).id === i.id;
      const falta = i.preco - p.moedas;
      const botao = i.foto ? botoesFoto(Boolean(p.foto), usando)
        : usando ? `<button class="botao mini item-usando" disabled>✓ Equipado</button>`
        : tem ? `<button class="botao mini secundario" data-equipar="${i.id}">Equipar</button>`
        : falta > 0 ? `<button class="botao mini item-caro" disabled>🪙 ${fmt(i.preco)} <small>faltam ${fmt(falta)}</small></button>`
        : `<button class="botao mini primario" data-comprar="${i.id}">🪙 ${fmt(i.preco)}</button>`;
      return `<div class="item${usando ? " usando" : ""}${tem ? " tem" : ""}" data-id="${i.id}">
          <div class="item-vitrine">${vitrine(i)}</div>
          <div class="item-nome">${esc(i.nome)}${i.preco === 0 ? ` <small>grátis</small>` : ""}</div>
          ${botao}
        </div>`;
    }).join("");
    this.corpo.innerHTML = `
      <nav class="loja-cats">${abas}</nav>
      <p class="loja-dica">Tudo aqui é visual: muda o jeito do jogo, não as regras. Ganhe moedas vencendo o bot, jogando online e ganhando batalhas.</p>
      <div class="loja-grade">${itens}</div>`;
    this.corpo.querySelectorAll("[data-cat]").forEach((b) => { b.onclick = () => { tocar("cursor"); this.cat = b.dataset.cat; this.desenharLoja(); }; });
    this.corpo.querySelectorAll("[data-comprar]").forEach((b) => { b.onclick = () => this.comprar(b.dataset.comprar, b); });
    this.corpo.querySelectorAll("[data-foto]").forEach((b) => { b.onclick = () => this.trocarFoto(); });
    this.corpo.querySelectorAll("[data-equipar]").forEach((b) => {
      b.onclick = () => { equipar(b.dataset.equipar); tocar("confirmar"); this.desenharLoja(); };
    });
  }

  /** Escolhe, recorta e salva a foto do avatar. */
  async trocarFoto() {
    tocar("pop");
    const r = await escolherFoto({ podeRemover: Boolean(fotoDoPerfil()), aoErro: (m) => { tocar("erro"); toast(m, "alerta"); } });
    if (!r) return;
    if (r === "remover") { removerFoto(); toast("Foto removida.", "info"); }
    else {
      const ok = definirFoto(r);
      if (ok.erro) { tocar("erro"); toast(ok.erro, "alerta"); return; }
      tocar("compra");
      toast("Sua foto agora é o seu avatar! 📸", "sucesso");
    }
    if (this.aba === "loja") this.desenharLoja(); else this.desenharPerfil();
  }

  comprar(id, botao) {
    const r = comprar(id);
    if (r.erro) { tocar("erro"); toast(r.erro, "alerta"); return; }
    tocar("compra");
    const card = botao.closest(".item");
    const ret = card.getBoundingClientRect();
    moedasVoando(ret.left + ret.width / 2, ret.top + ret.height / 2, $(".perfil-saldo", this.el), 6, true);
    toast(`${ITEM[id].nome} é seu! ✨`, "sucesso");
    this.desenharLoja();
    const novo = this.corpo.querySelector(`.item[data-id="${id}"]`);
    novo?.classList.add("comprado");
  }
}

/** Botões do card "Sua foto" na loja. */
function botoesFoto(temFoto, usando) {
  if (!temFoto) return `<button class="botao mini primario" data-foto>📷 Enviar foto</button>`;
  return `<div class="item-botoes">
      ${usando ? `<button class="botao mini item-usando" disabled>✓ Equipado</button>` : `<button class="botao mini secundario" data-equipar="av-foto">Equipar</button>`}
      <button class="botao mini secundario" data-foto title="Trocar foto">🔄</button>
    </div>`;
}

/** Miniatura de um item na loja. */
function vitrine(i) {
  const estilo = estiloDoItem(i);
  switch (i.cat) {
    case "tabuleiro": {
      const casas = Array.from({ length: 16 }, (_, k) => `<i class="${(k + Math.floor(k / 4)) % 2 ? "escura" : "clara"}"></i>`).join("");
      const foto = i.imagem ? ` com-imagem" style="${estilo};--vit-imagem:url('${new URL(i.mini || i.imagem, document.baseURI).href}')` : `" style="${estilo}`;
      return `<div class="vit-tabuleiro${foto}">${casas}
        <span class="peca-estatica brancas">${svgPeca("n")}</span><span class="peca-estatica pretas">${svgPeca("q")}</span></div>`;
    }
    case "pecas": {
      const est = estiloDoItemPecas(i);
      return `<div class="vit-pecas" style="${estilo}">
        <span class="peca-estatica brancas">${svgPeca("k", est)}</span><span class="peca-estatica brancas">${svgPeca("p", est)}</span>
        <span class="peca-estatica pretas">${svgPeca("n", est)}</span><span class="peca-estatica pretas">${svgPeca("q", est)}</span></div>`;
    }
    case "arena":
      return `<div class="vit-arena" style="${estilo}"><i class="ceu"></i><i class="lua"></i><i class="monte"></i>${cenaHtml(i.cena)}<i class="chao"></i></div>`;
    case "avatar": {
      if (!i.foto) return `<div class="vit-avatar">${i.emoji}</div>`;
      const f = fotoDoPerfil();
      return f ? `<div class="vit-avatar vit-foto"><img src="${f}" alt="" draggable="false"></div>`
        : `<div class="vit-avatar vit-foto vazia"><span>📷</span></div>`;
    }
    case "titulo":
      return `<div class="vit-titulo">🎖<span>${esc(i.nome)}</span></div>`;
    default: return "";
  }
}

/* ================================================================ recompensa */

/** Bloco da janela de fim de partida. r = retorno de registrarPartida (ou null). */
export function htmlRecompensa(r, aviso = "") {
  if (!r) return aviso ? `<p class="recompensa-aviso">${aviso}</p>` : "";
  const avisoR = r.aviso ? `<p class="recompensa-aviso">${esc(r.aviso)}</p>` : "";
  if (!r.total && !r.linhas.length) return avisoR || `<p class="recompensa-aviso">Partida curta demais para valer moedas (mínimo de 10 lances).</p>`;
  const linhas = r.linhas.map((l, i) => `<li style="--i:${i}" class="${l.perda ? "perda" : ""}"><span>${esc(l.texto)}</span><b>${l.perda ? "−" : "+"}${l.valor}</b></li>`).join("");
  return `<div class="recompensa">
      <div class="recompensa-total">🪙 <b data-total="${r.total}">+0</b></div>
      ${linhas ? `<ul class="recompensa-linhas">${linhas}</ul>` : ""}
      <small class="recompensa-saldo">Saldo: ${fmt(r.saldo)} moedas</small>
    </div>${avisoR}`;
}

/** Conta o total de 0 até o valor e manda moedas voando para a carteira do topo. */
export function animarRecompensa(raiz) {
  const b = raiz.querySelector(".recompensa-total b");
  if (!b) return;
  const total = Number(b.dataset.total) || 0;
  if (!total) { b.textContent = "+0"; return; }
  const t0 = performance.now(), dur = Math.min(1400, 500 + total * 12);
  setTimeout(() => {
    tocar("moeda");
    const passo = (t) => {
      const k = Math.min(1, (t - t0 - 350) / dur);
      if (k < 0) { requestAnimationFrame(passo); return; }
      b.textContent = `+${Math.round(total * (1 - Math.pow(1 - k, 3)))}`;
      if (k < 1) requestAnimationFrame(passo);
      else {
        b.parentElement.classList.add("pronto");
        const r = b.getBoundingClientRect();
        moedasVoando(r.left + r.width / 2, r.top + r.height / 2, $("#btn-perfil"), Math.min(10, 3 + Math.floor(total / 10)));
      }
    };
    requestAnimationFrame(passo);
  }, 350);
}

/** Moedinhas que saem de (x,y) e voam até o elemento alvo (ou "caem" dele, se gastando). */
function moedasVoando(x, y, alvo, qtd = 6, gastando = false) {
  if (!alvo) return;
  const a = alvo.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  for (let i = 0; i < qtd; i++) {
    const m = document.createElement("span");
    m.className = "moeda-voando";
    m.textContent = "🪙";
    const [x0, y0, x1, y1] = gastando ? [ax, ay, x, y] : [x, y, ax, ay];
    m.style.cssText = `left:${x0}px;top:${y0}px;--dx:${x1 - x0}px;--dy:${y1 - y0}px;--sx:${(Math.random() - 0.5) * 120}px;--sy:${-40 - Math.random() * 80}px;animation-delay:${i * 60}ms`;
    document.body.appendChild(m);
    m.addEventListener("animationend", () => {
      m.remove();
      if (!gastando && i === qtd - 1) tocar("moeda");
    });
  }
}
