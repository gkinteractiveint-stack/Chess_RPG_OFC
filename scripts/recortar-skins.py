"""Recorta as folhas de peças (6 colunas x 2 linhas de 512 px: p n b r q k; brancas em cima)
em imagens quadradas por peça, TODAS na mesma escala dentro de cada folha (o peão continua
menor que o rei e nada é esticado), e gera o tabuleiro. Uso: python scripts/recortar-skins.py"""
from PIL import Image
import os

ORIGEM = "assets/teste-sprites-xadrez"
DESTINO = "assets/skins"
FOLHAS = {"deco": "pecas-xadrez-art-deco.png", "madeira": "pecas-xadrez-realistas-madeira.png", "pedra": "pecas-xadrez-realistas-pedra.png"}
TIPOS = "pnbrqk"
LADO = 256  # px da imagem final

for nome, arq in FOLHAS.items():
    im = Image.open(os.path.join(ORIGEM, arq)).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 24 else 0)
    caixas = {}
    for lin, cor in enumerate("bp"):
        for col, t in enumerate(TIPOS):
            x0, y0 = col * 512, lin * 512
            bx = a.crop((x0, y0, x0 + 512, y0 + 512)).getbbox()
            caixas[cor + t] = (x0 + bx[0], y0 + bx[1], x0 + bx[2], y0 + bx[3])
    # quadrado comum da folha: cabe a peça mais alta e a mais larga, com folga
    s = max(max(c[3] - c[1] for c in caixas.values()), max(c[2] - c[0] for c in caixas.values())) + 8
    os.makedirs(os.path.join(DESTINO, nome), exist_ok=True)
    for chave, (x1, y1, x2, y2) in caixas.items():
        cx = (x1 + x2) / 2
        caixa = (round(cx - s / 2), y2 + 4 - s, round(cx - s / 2) + s, y2 + 4)  # pé encostado embaixo
        peca = Image.new("RGBA", (s, s))
        peca.alpha_composite(im.crop(caixa))
        peca.resize((LADO, LADO), Image.LANCZOS).save(os.path.join(DESTINO, nome, chave + ".webp"), quality=90, method=6)
    print(nome, "quadrado", s, "px")

# Tabuleiro: só as 64 casas (a moldura do jogo faz a borda)
tab = Image.open(os.path.join(ORIGEM, "tabuleiro-realista-madeira-2048.png")).convert("RGB")
# a moldura tem 130 px de cada lado (casas de ~223,5 px): recorta exatamente as 8x8 casas
casas = tab.crop((130, 130, 1918, 1918)).resize((1536, 1536), Image.LANCZOS)
casas.save(os.path.join(DESTINO, "tab-madeira.webp"), quality=86, method=6)
casas.resize((512, 512), Image.LANCZOS).save(os.path.join(DESTINO, "tab-madeira-mini.webp"), quality=86)
print("tabuleiro", casas.size)
