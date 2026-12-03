/**
 * recorteFoto.js — Escolher uma foto do aparelho e recortar o avatar.
 *
 *   escolherFoto({ podeRemover }) → Promise<string|null|"remover">
 *     string   = data URL JPEG quadrada, pequena (vai para o perfil e para a nuvem)
 *     null     = cancelou
 *     "remover"= pediu para apagar a foto atual
 *
 * Arrastar move a foto dentro do círculo; roda do mouse, pinça (dois dedos)
 * ou a barrinha dão zoom. A imagem nunca sai do aparelho: tudo acontece num canvas.
 */
import { tocar } from "./som.js";

const LADO_FINAL = 192;  // px da foto salva (aparece no máximo a ~100px na tela)
const QUALIDADE = 0.85;
const ZOOM_MAX = 4;

/** Abre o seletor de arquivos do sistema. */
function pedirArquivo() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] || null);
    // se a pessoa fechar o seletor sem escolher, o foco volta para a página
    window.addEventListener("focus", () => setTimeout(() => { if (!input.files?.length) resolve(null); }, 600), { once: true });
    input.click();
  });
}

function carregarImagem(arquivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("formato")); };
    img.src = url;
  });
}

/**
 * @param {{podeRemover?: boolean, aoErro?: (msg:string)=>void}} [o]
 */
export async function escolherFoto(o = {}) {
  const arquivo = await pedirArquivo();
  if (!arquivo) return null;
  if (!arquivo.type.startsWith("image/")) { o.aoErro?.("Escolha um arquivo de imagem."); return null; }
  if (arquivo.size > 25 * 1024 * 1024) { o.aoErro?.("Imagem grande demais (máximo 25 MB)."); return null; }
  let carregada;
  try { carregada = await carregarImagem(arquivo); }
  catch { o.aoErro?.("Não deu para abrir essa imagem. Tente uma foto JPG ou PNG."); return null; }
  try { return await recortar(carregada.img, o); }
  finally { URL.revokeObjectURL(carregada.url); }
}

function recortar(img, o) {
  return new Promise((resolve) => {
    const W = img.naturalWidth, H = img.naturalHeight;
    const el = document.createElement("div");
    el.className = "recorte-fundo";
    el.innerHTML = `
      <div class="recorte-janela" role="dialog" aria-label="Ajustar foto">
        <h2>Ajuste sua foto</h2>
        <p>Arraste para posicionar e use o zoom.</p>
        <div class="recorte-area"><img alt="" draggable="false"><div class="recorte-mascara"></div></div>
        <label class="recorte-zoom"><span>－</span><input type="range" min="1" max="${ZOOM_MAX}" step="0.01" value="1" aria-label="Zoom"><span>＋</span></label>
        <div class="recorte-botoes">
          ${o.podeRemover ? `<button class="botao mini perigo-suave" data-r="remover">🗑 Remover foto</button>` : ""}
          <button class="botao secundario" data-r="cancelar">Cancelar</button>
          <button class="botao primario" data-r="ok">✓ Usar foto</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const area = el.querySelector(".recorte-area");
    const foto = area.querySelector("img");
    const barra = el.querySelector("input[type=range]");
    foto.src = img.src;

    const V = () => area.clientWidth; // lado do círculo na tela
    let zoom = 1, x = 0, y = 0;       // x, y: deslocamento do centro da foto (px de tela)
    const escala = () => (V() / Math.min(W, H)) * zoom;

    function limitar() {
      const s = escala(), v = V();
      const mx = Math.max(0, (W * s - v) / 2), my = Math.max(0, (H * s - v) / 2);
      x = Math.min(mx, Math.max(-mx, x));
      y = Math.min(my, Math.max(-my, y));
    }
    function pintar() {
      limitar();
      foto.style.width = `${W}px`;
      foto.style.height = `${H}px`;
      foto.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${escala()})`;
    }
    function mudarZoom(z, cx = 0, cy = 0) {
      const novo = Math.min(ZOOM_MAX, Math.max(1, z));
      // mantém o ponto sob o dedo/cursor parado enquanto aproxima
      const f = novo / zoom;
      x = cx - (cx - x) * f;
      y = cy - (cy - y) * f;
      zoom = novo;
      barra.value = String(zoom);
      pintar();
    }

    // arrastar e pinçar
    const dedos = new Map();
    let distAntes = 0;
    const centroArea = (e) => { const r = area.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
    area.addEventListener("pointerdown", (e) => {
      area.setPointerCapture(e.pointerId);
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      area.classList.add("arrastando");
    });
    area.addEventListener("pointermove", (e) => {
      const antes = dedos.get(e.pointerId);
      if (!antes) return;
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dedos.size === 2) {
        const [a, b] = [...dedos.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (distAntes) {
          const r = area.getBoundingClientRect();
          mudarZoom(zoom * (d / distAntes), (a.x + b.x) / 2 - r.left - r.width / 2, (a.y + b.y) / 2 - r.top - r.height / 2);
        }
        distAntes = d;
      } else {
        x += e.clientX - antes.x;
        y += e.clientY - antes.y;
        pintar();
      }
    });
    const soltar = (e) => {
      dedos.delete(e.pointerId);
      distAntes = 0;
      if (!dedos.size) area.classList.remove("arrastando");
    };
    area.addEventListener("pointerup", soltar);
    area.addEventListener("pointercancel", soltar);
    area.addEventListener("wheel", (e) => {
      e.preventDefault();
      const [cx, cy] = centroArea(e);
      mudarZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), cx, cy);
    }, { passive: false });
    barra.addEventListener("input", () => mudarZoom(Number(barra.value)));

    function gerar() {
      const s = escala(), v = V();
      const lado = v / s;                 // pedaço da foto original que cabe no círculo
      const cx = W / 2 - x / s, cy = H / 2 - y / s;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = LADO_FINAL;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#1a1f36"; // fundo para PNG transparente
      ctx.fillRect(0, 0, LADO_FINAL, LADO_FINAL);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, cx - lado / 2, cy - lado / 2, lado, lado, 0, 0, LADO_FINAL, LADO_FINAL);
      return canvas.toDataURL("image/jpeg", QUALIDADE);
    }

    function fechar(valor) {
      document.removeEventListener("keydown", teclado);
      el.classList.add("saindo");
      setTimeout(() => el.remove(), 220);
      resolve(valor);
    }
    const teclado = (e) => { if (e.key === "Escape") fechar(null); };
    document.addEventListener("keydown", teclado);
    el.addEventListener("pointerdown", (e) => { if (e.target === el) fechar(null); });
    el.querySelector("[data-r=cancelar]").onclick = () => { tocar("pop"); fechar(null); };
    el.querySelector("[data-r=remover]")?.addEventListener("click", () => fechar("remover"));
    el.querySelector("[data-r=ok]").onclick = () => fechar(gerar());

    requestAnimationFrame(pintar);
  });
}
