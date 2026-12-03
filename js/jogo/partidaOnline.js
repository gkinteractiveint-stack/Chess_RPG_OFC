/**
 * partidaOnline.js — Tela de uma sala online (para host, jogadores e espectadores).
 *
 * Só desenha a réplica do estado que o ClienteSala mantém e transforma cliques
 * em intenções. NUNCA decide nada sozinha: quem valida é o host.
 *
 * Jogada otimista: ao soltar a peça, a jogada é aplicada localmente (pela
 * interface Regras) e já aparece no tabuleiro; a intenção vai para o host.
 * Se o host confirmar, o estado oficial chega idêntico e nada pisca.
 * Se rejeitar, a peça desliza de volta para onde o estado oficial manda.
 */
import { obterRegras } from "../regras/index.js";
import { corOposta } from "../regras/interface.js";
import { Tabuleiro } from "../ui/tabuleiro.js";
import { PainelPartida } from "../ui/painelPartida.js";
import { tocar } from "../ui/som.js";
import { toast } from "../ui/toast.js";
import { abrirModal } from "../ui/modal.js";
import { confete } from "../ui/efeitos.js";
import { textoResultado, TITULO_RESULTADO } from "./motorPartida.js";
import { criarRelogio } from "./relogio.js";
import { nomeDe } from "../sala/estadoSala.js";

const COR_PT = { brancas: "brancas", pretas: "pretas" };
const $ = (s, r = document) => r.querySelector(s);

export class PartidaOnline {
  /**
   * @param {object} o
   * @param {HTMLElement} o.tela      #tela-partida
   * @param {ClienteSala} o.cliente
   * @param {HostSala|null} o.host    presente só no navegador de quem criou a sala
   * @param {()=>void} o.aoSair
   */
  constructor({ tela, cliente, host = null, aoSair }) {
    this.tela = tela;
    this.cliente = cliente;
    this.host = host;
    this.aoSair = aoSair;
    this.regras = obterRegras(cliente.estado.regras);
    this.pecasIniciais = this.regras.pecas(this.regras.estadoInicial());
    this.cacheTabuleiro = { chave: null, estado: null };
    this.chaveExibida = null;  // qual tabuleiro (serializado) está desenhado agora
    this.nExibido = 0;         // quantos lances o tabuleiro desenhado tem
    this.pendente = false;     // jogada otimista aguardando o host
    this.resultadoVisto = null;
    this.empateVisto = null;

    tela.dataset.modo = "online";
    this.painel = new PainelPartida(tela);
    this.tabuleiro = new Tabuleiro($("#tabuleiro", tela), {
      colunas: this.regras.info.colunas,
      linhas: this.regras.info.linhas,
      jogadasLegais: (casa) => (this.possoJogar() ? this.regras.jogadasLegais(this.estadoRegras(), casa) : []),
      podeSelecionar: (_c, peca) => this.possoJogar() && peca.cor === this.cliente.minhaCor,
      aoJogar: (j) => this.jogar(j),
    });
    this.ligarBotoes();
    this.ligarCliente();
    this.relogioTimer = setInterval(() => this.painel.atualizarRelogios(this.relogioExibido()), 100);
    this.orientacao = null;
    this.atualizar(null, true);
    this.tabuleiro.animarEntrada();
    tocar("inicio");
    window.addEventListener("beforeunload", this.avisoSaida);
  }

  /* ------------------------------------------------------------ dados derivados */

  get estado() { return this.cliente.estado; }
  get partida() { return this.estado?.partida || null; }

  /** Estado das regras da partida oficial (desserializado uma vez por versão). */
  estadoRegras() {
    const p = this.partida;
    if (!p) return this.regras.estadoInicial();
    if (this.cacheTabuleiro.chave !== p.tabuleiro) {
      this.cacheTabuleiro = { chave: p.tabuleiro, estado: this.regras.desserializar(p.tabuleiro) };
    }
    return this.cacheTabuleiro.estado;
  }

  possoJogar() {
    const p = this.partida;
    const cor = this.cliente.minhaCor;
    return Boolean(p && !p.resultado && cor && !this.pendente && this.regras.vezDe(this.estadoRegras()) === cor);
  }

  relogioExibido() {
    return this.partida?.relogio || criarRelogio(this.estado?.config?.tempo);
  }

  /* ------------------------------------------------------------ rede → tela */

  ligarCliente() {
    const c = this.cliente;
    c.on("estado", (campos) => this.atualizar(campos));
    c.on("rejeitada", (motivo) => {
      toast(`Jogada recusada pelo host: ${motivo}`, "erro");
      tocar("erro");
      this.pendente = false;
      this.chaveExibida = null; // força redesenhar o oficial: a peça volta deslizando
      this.desenharTabuleiro();
    });
    c.on("aviso", (texto, nivel) => toast(texto, nivel || "info"));
    c.on("latencia", () => this.atualizarConexao());
    c.on("desconectado", () => this.conexaoPerdida());
  }

  atualizar(campos, primeira = false) {
    if (!this.estado) return;
    const minha = this.cliente.minhaCor;
    const orient = minha || (this.orientacao || "brancas");
    if (orient !== this.orientacao) {
      this.orientacao = orient;
      this.tabuleiro.definirOrientacao(orient);
      this.painel.definirOrientacao(orient);
      if (minha === "pretas" && !primeira) toast("Você está de pretas — tabuleiro girado", "info", 2200);
    }
    if (primeira || !campos || "participantes" in campos || "mesa" in campos || "hostId" in campos) {
      const e = this.estado;
      const nome = (cor) => {
        const id = e.mesa[cor];
        if (!id) return "Assento livre";
        return `${id === e.hostId ? "👑 " : ""}${nomeDe(e, id)}${id === this.cliente.meuId ? " (você)" : ""}`;
      };
      this.painel.definirJogadores({ brancas: nome("brancas"), pretas: nome("pretas") });
      this.desenharSala();
    }
    if (primeira || !campos || "partida" in campos) {
      this.pendente = false;
      this.desenharTabuleiro();
    }
    if (primeira || !campos || "partida" in campos || "mesa" in campos || "propostaEmpate" in campos || "revanche" in campos) {
      this.atualizarStatus();
      this.atualizarBotoes();
      this.verificarEmpate();
      this.verificarFim();
    }
    this.atualizarConexao();
  }

  desenharTabuleiro() {
    const p = this.partida;
    const chave = p ? p.tabuleiro : "inicial";
    const est = this.estadoRegras();
    const nLances = p?.lances?.length || 0;
    if (chave !== this.chaveExibida) {
      const pecas = this.regras.pecas(est);
      if (nLances === this.nExibido + 1) {
        const lance = p.lances[nLances - 1];
        this.tabuleiro.render(pecas, { lance });
        this.somDoLance(lance, est);
      } else if (nLances === 0 && this.nExibido > 0) {
        // Partida nova (revanche / outra dupla): peças voltam e caem de novo.
        this.tabuleiro.limparFim();
        this.tabuleiro.render(pecas, { animar: false });
        this.tabuleiro.animarEntrada();
        tocar("inicio");
        this.resultadoVisto = null;
      } else {
        this.tabuleiro.render(pecas, { animar: this.chaveExibida !== null });
      }
      this.chaveExibida = chave;
      this.nExibido = nLances;
    }
    this.tabuleiro.definirUltimoLance(p?.lances?.[nLances - 1] || null);
    this.tabuleiro.definirXeque(this.regras.casaEmXeque(est));
    this.painel.atualizarHistorico(this.regras.historico(est));
    this.painel.atualizarCapturas(this.regras.pecas(est), this.pecasIniciais);
    this.tabuleiro.bloquear(!p || Boolean(p.resultado));
  }

  somDoLance(lance, est) {
    if (this.regras.casaEmXeque(est)) tocar("xeque");
    else if (lance.captura) tocar("capturar");
    else if (lance.san?.startsWith("O-")) tocar("roque");
    else tocar("mover");
  }

  /** Clique/arrasto do jogador: otimista na tela, intenção para o host. */
  jogar(jogada) {
    if (!this.possoJogar()) return false;
    const r = this.regras.aplicar(this.estadoRegras(), jogada);
    if (r.erro) return false;
    this.tabuleiro.render(this.regras.pecas(r.estado), { lance: r.lance });
    this.somDoLance(r.lance, r.estado);
    this.tabuleiro.definirUltimoLance(r.lance);
    this.tabuleiro.definirXeque(this.regras.casaEmXeque(r.estado));
    this.chaveExibida = this.regras.serializar(r.estado); // igual ao que o host vai mandar
    this.nExibido += 1;
    this.pendente = true;
    this.cliente.jogar(jogada);
    this.painel.definirStatus("Enviando lance…", "bot");
    return true;
  }

  /* ------------------------------------------------------------ painel lateral */

  atualizarStatus() {
    const e = this.estado;
    const p = this.partida;
    const minha = this.cliente.minhaCor;
    if (!p) {
      const sentados = (e.mesa.brancas ? 1 : 0) + (e.mesa.pretas ? 1 : 0);
      this.painel.definirStatus(!minha && sentados < 2 ? "Sente-se para jogar! 🪑" : `Aguardando jogadores… (${sentados}/2)`, "bot");
      return;
    }
    if (p.resultado) {
      const fimMesa = !e.mesa.brancas || !e.mesa.pretas;
      this.painel.definirStatus(`${textoResultado(p.resultado)}${fimMesa ? " · aguardando jogadores" : ""}`, "fim");
      return;
    }
    const est = this.estadoRegras();
    const vez = this.regras.vezDe(est);
    const xeque = this.regras.casaEmXeque(est);
    const nomeVez = nomeDe(e, e.mesa[vez]);
    if (minha === vez) this.painel.definirStatus(xeque ? "Xeque! Defenda seu rei!" : "Sua vez!", xeque ? "xeque" : vez);
    else if (minha) this.painel.definirStatus(xeque ? `Xeque em ${nomeVez}!` : `Vez de ${nomeVez}`, xeque ? "xeque" : vez);
    else this.painel.definirStatus(`👁 Assistindo · ${xeque ? "xeque! " : ""}vez de ${nomeVez}`, xeque ? "xeque" : vez);
  }

  desenharSala() {
    const e = this.estado;
    $("#sala-nome", this.tela).textContent = e.config.nome;
    $("#sala-codigo", this.tela).textContent = e.salaId;
    const eu = this.cliente.meuId;
    const minha = this.cliente.minhaCor;
    const pessoa = (id, extra = "") => {
      const li = document.createElement("li");
      li.className = "pessoa";
      li.innerHTML = `<span class="pessoa-nome"></span>${extra}`;
      li.firstChild.textContent = `${id === e.hostId ? "👑 " : ""}${nomeDe(e, id)}${id === eu ? " (você)" : ""}`;
      if (id === eu) li.classList.add("eu");
      return li;
    };
    const mesa = $("#sala-mesa", this.tela);
    mesa.innerHTML = "";
    for (const cor of ["brancas", "pretas"]) {
      const id = e.mesa[cor];
      const icone = `<i class="bolinha ${cor}"></i>`;
      if (id) {
        const li = pessoa(id);
        li.insertAdjacentHTML("afterbegin", icone);
        mesa.appendChild(li);
      } else {
        const li = document.createElement("li");
        li.className = "pessoa livre";
        li.innerHTML = `${icone}<span class="pessoa-nome">Assento livre</span>`;
        if (!minha) {
          const b = document.createElement("button");
          b.className = "botao primario mini";
          b.textContent = "Sentar";
          b.onclick = () => { tocar("pop"); this.cliente.sentar(cor); };
          li.appendChild(b);
        }
        mesa.appendChild(li);
      }
    }
    const lista = $("#sala-espectadores", this.tela);
    lista.innerHTML = "";
    for (const id of e.espectadores) lista.appendChild(pessoa(id));
    if (!e.espectadores.length) lista.innerHTML = `<li class="pessoa vazia">Ninguém assistindo</li>`;
    $("#sala-qtd-espectadores", this.tela).textContent = `(${e.espectadores.length})`;
  }

  atualizarBotoes() {
    const p = this.partida;
    const e = this.estado;
    const minha = this.cliente.minhaCor;
    const emJogo = Boolean(p && !p.resultado);
    const mostrar = (id, sim) => { $(id, this.tela).hidden = !sim; };
    mostrar("#btn-empate", minha && emJogo);
    mostrar("#btn-desistir", minha && emJogo);
    mostrar("#btn-revanche", minha && p?.resultado && e.mesa.brancas && e.mesa.pretas);
    mostrar("#btn-levantar", minha && !emJogo);
    mostrar("#btn-girar", !minha);
    const empate = $("#btn-empate", this.tela);
    empate.disabled = e.propostaEmpate === minha;
    empate.lastChild.textContent = e.propostaEmpate === minha ? " Proposto…" : " Empate";
    const rev = $("#btn-revanche", this.tela);
    const pedi = e.revanche?.includes(this.cliente.meuId);
    rev.disabled = pedi;
    rev.lastChild.textContent = pedi ? " Aguardando…" : " Revanche";
    $("#btn-sair-texto", this.tela).textContent = this.host ? "Encerrar sala" : "Sair da sala";
  }

  atualizarConexao() {
    const el = document.getElementById("conexao");
    el.hidden = false;
    el.classList.remove("p2p", "relay", "host");
    const tipo = this.cliente.tipoConexao;
    const ms = this.cliente.latencia;
    let texto, classe;
    if (tipo === "local") { texto = "Você é o host 👑"; classe = "host"; }
    else if (tipo === "p2p") { texto = "P2P direto"; classe = "p2p"; }
    else { texto = "via servidor (plano B)"; classe = "relay"; }
    el.classList.add(classe);
    el.querySelector(".conexao-texto").textContent = texto;
    el.querySelector(".conexao-ping").textContent = tipo !== "local" && ms != null ? `${ms} ms` : "";
  }

  /* ------------------------------------------------------------ empate e fim */

  async verificarEmpate() {
    const e = this.estado;
    const minha = this.cliente.minhaCor;
    const proposta = e.propostaEmpate;
    if (!minha || !proposta || proposta === minha || this.empateVisto === this.partida?.lances?.length) return;
    this.empateVisto = this.partida?.lances?.length;
    tocar("pop");
    const nome = nomeDe(e, e.mesa[corOposta(minha)]);
    const ok = await abrirModal({
      titulo: "Proposta de empate",
      conteudo: `<p><strong class="nome-empate"></strong> propõe empate. Aceita?</p>`,
      aoAbrir: (r) => { r.querySelector(".nome-empate").textContent = nome; },
      botoes: [{ texto: "Recusar", valor: false, classe: "secundario" }, { texto: "Aceitar empate", valor: true, classe: "primario" }],
    });
    if (this.estado?.propostaEmpate === proposta && ok !== null) this.cliente.responderEmpate(Boolean(ok));
  }

  async verificarFim() {
    const p = this.partida;
    if (!p?.resultado) return;
    const chave = p.tabuleiro + p.resultado.tipo;
    if (this.resultadoVisto === chave) return;
    this.resultadoVisto = chave;
    const res = p.resultado;
    const minha = this.cliente.minhaCor;
    const est = this.estadoRegras();
    if (res.tipo === "xequeMate") this.tabuleiro.definirMate(this.regras.casaEmXeque(est));
    await new Promise((r) => setTimeout(r, res.tipo === "xequeMate" ? 1300 : 400));
    if (this.resultadoVisto !== chave || this.fechada) return;

    const venci = minha && res.vencedor === minha;
    const perdi = minha && res.vencedor && res.vencedor !== minha;
    if (venci || (!minha && res.vencedor)) { tocar("vitoria"); confete(); } else if (perdi) tocar("erro"); else tocar("empate");
    const e = this.estado;
    const nomeV = res.vencedor ? nomeDe(e, e.mesa[res.vencedor]) : "";
    const icone = venci ? "🏆" : perdi ? "😵" : res.vencedor ? "🏆" : "🤝";
    const frase = venci ? "Você venceu!" : perdi ? "Não foi desta vez…" : res.vencedor ? `${nomeV} venceu!` : "Ninguém perdeu hoje.";
    const botoes = [{ texto: "Fechar", valor: "fechar", classe: "secundario" }];
    if (minha && e.mesa.brancas && e.mesa.pretas) botoes.push({ texto: "⚔ Revanche", valor: "revanche", classe: "primario" });
    const escolha = await abrirModal({
      titulo: TITULO_RESULTADO[res.tipo] || "Fim de jogo",
      classe: "modal-fim",
      conteudo: `<div class="fim-icone ${perdi ? "aperto" : "trofeu"}">${icone}</div><p class="fim-texto"></p><p class="fim-motivo"></p>`,
      aoAbrir: (r) => {
        r.querySelector(".fim-texto").textContent = frase;
        r.querySelector(".fim-motivo").textContent = textoResultado(res);
      },
      botoes,
    });
    if (escolha === "revanche") this.cliente.pedirRevanche();
  }

  /* ------------------------------------------------------------ botões e saída */

  ligarBotoes() {
    const on = (id, fn) => { $(id, this.tela).onclick = fn; };
    on("#btn-empate", () => { tocar("pop"); this.cliente.proporEmpate(); toast("Empate proposto", "info", 1800); });
    on("#btn-desistir", async () => {
      const ok = await abrirModal({
        titulo: "Desistir?",
        conteudo: "<p>Você vai entregar a partida.</p>",
        botoes: [{ texto: "Continuar jogando", valor: false, classe: "secundario" }, { texto: "Desistir", valor: true, classe: "perigo" }],
      });
      if (ok) this.cliente.desistir();
    });
    on("#btn-revanche", () => { tocar("pop"); this.cliente.pedirRevanche(); });
    on("#btn-levantar", () => { tocar("pop"); this.cliente.levantar(); });
    on("#btn-girar", () => {
      this.orientacao = this.tabuleiro.orientacao === "brancas" ? "pretas" : "brancas";
      this.tabuleiro.definirOrientacao(this.orientacao);
      this.painel.definirOrientacao(this.orientacao);
    });
    on("#btn-copiar-codigo", async () => {
      const link = `${location.origin}${location.pathname}?sala=${this.estado.salaId}`;
      try { await navigator.clipboard.writeText(link); toast(`Link copiado! Código: ${this.estado.salaId}`, "sucesso"); }
      catch { toast(`Código da sala: ${this.estado.salaId}`, "info", 6000); }
    });
    on("#btn-sair", async () => {
      const ok = await abrirModal({
        titulo: this.host ? "Encerrar a sala?" : "Sair da sala?",
        conteudo: this.host
          ? "<p>Você é o host: sair <strong>encerra a sala para todos</strong>. (A migração automática de host chega na Etapa 4.)</p>"
          : "<p>Se estiver jogando, você perde a partida por abandono.</p>",
        botoes: [{ texto: "Ficar", valor: false, classe: "secundario" }, { texto: this.host ? "Encerrar" : "Sair", valor: true, classe: "perigo" }],
      });
      if (ok) this.sair();
    });
  }

  avisoSaida = (e) => { e.preventDefault(); e.returnValue = ""; };

  async conexaoPerdida() {
    if (this.fechada) return;
    this.parar();
    await abrirModal({
      titulo: "Conexão perdida",
      conteudo: "<p>A conexão com o host caiu ou a sala foi encerrada.</p><p class='fim-motivo'>(Reconexão e migração automática de host chegam na Etapa 4.)</p>",
      botoes: [{ texto: "Voltar ao lobby", valor: true, classe: "primario" }],
      fechavel: false,
    });
    this.aoSair?.();
  }

  parar() {
    this.fechada = true;
    clearInterval(this.relogioTimer);
    window.removeEventListener("beforeunload", this.avisoSaida);
    document.getElementById("conexao").hidden = true;
    delete this.tela.dataset.modo;
    for (const id of ["#btn-revanche", "#btn-levantar"]) $(id, this.tela).hidden = true;
    for (const id of ["#btn-empate", "#btn-desistir", "#btn-girar"]) $(id, this.tela).hidden = false;
  }

  async sair() {
    this.parar();
    this.cliente.sair();
    if (this.host) await this.host.encerrar();
    this.aoSair?.();
  }
}
