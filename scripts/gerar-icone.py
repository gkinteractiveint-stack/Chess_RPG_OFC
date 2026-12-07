"""gerar-icone.py — Ícone e tela de abertura do app Android a partir da capa
assets/capa-chessnr-novas-formas-500x500.png (fundo azul-noite #0C1122).
Rodar da raiz do projeto: python scripts/gerar-icone.py"""
from PIL import Image, ImageDraw
import glob, os

RES = "android/app/src/main/res"
CAPA = Image.open("assets/capa-chessnr-novas-formas-500x500.png").convert("RGBA")
FUNDO = CAPA.getpixel((2, 2))[:3]  # a cor das bordas da própria capa
LEGADO = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

def capa(n):
    return CAPA.resize((n, n), Image.LANCZOS)

def recorte(img, raio):
    """Aplica cantos arredondados (raio em px) mantendo a transparência fora."""
    n = img.size[0]
    mascara = Image.new("L", (n, n), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, n - 1, n - 1), radius=raio, fill=255)
    out = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    out.paste(img, (0, 0), mascara)
    return out

for dens, n in LEGADO.items():
    pasta = f"{RES}/mipmap-{dens}"
    # ícone antigo (Android < 8): quadrado arredondado e redondo, capa inteira
    recorte(capa(n), n * 0.22).save(f"{pasta}/ic_launcher.png")
    redondo = Image.new("RGBA", (n, n), FUNDO + (255,))  # capa menor dentro do círculo: o texto não corta
    lado = int(n * 0.74)
    redondo.alpha_composite(capa(lado), ((n - lado) // 2, (n - lado) // 2))
    recorte(redondo, n / 2).save(f"{pasta}/ic_launcher_round.png")
    # ícone adaptativo: tela de 108dp; o celular recorta (círculo, gota...) em
    # ~72dp no centro. A capa vai com 66dp para o "ChessNR" nunca ser cortado,
    # e o resto é a mesma cor do fundo da capa (fica parecendo uma peça só).
    m = int(n * 108 / 48)
    frente = Image.new("RGBA", (m, m), (0, 0, 0, 0))
    lado = int(m * 66 / 108)
    frente.alpha_composite(capa(lado), ((m - lado) // 2, (m - lado) // 2))
    frente.save(f"{pasta}/ic_launcher_foreground.png")

with open(f"{RES}/values/ic_launcher_background.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            f'    <color name="ic_launcher_background">#{FUNDO[0]:02X}{FUNDO[1]:02X}{FUNDO[2]:02X}</color>\n</resources>\n')

# tela de abertura (Android < 12 mostra esta imagem; mantém o tamanho de cada arquivo)
for arq in glob.glob(f"{RES}/drawable*/splash.png"):
    w, h = Image.open(arq).size
    tela = Image.new("RGBA", (w, h), FUNDO + (255,))
    lado = int(min(w, h) * 0.55)
    tela.alpha_composite(capa(lado), ((w - lado) // 2, (h - lado) // 2))
    tela.convert("RGB").save(arq)

print("icones e splash gerados")
