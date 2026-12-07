"""gerar-icone.py — Ícone do app Android: cavalo ♞ dourado no fundo do jogo.
Rodar (depois de `npx cap add android`): python scripts/gerar-icone.py"""
from PIL import Image, ImageDraw, ImageFont
import os

RES = "android/app/src/main/res"
FUNDO, OURO, OURO_ESC = (14, 17, 32), (255, 209, 102), (196, 147, 42)
FONTE = "C:/Windows/Fonts/seguisym.ttf"
LEGADO = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

def cavalo(tam, escala):
    """Imagem transparente tam×tam com o cavalo centralizado (escala = fração da altura)."""
    img = Image.new("RGBA", (tam, tam), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONTE, int(tam * escala))
    x0, y0, x1, y1 = d.textbbox((0, 0), "♞", font=f)
    x, y = (tam - (x1 - x0)) / 2 - x0, (tam - (y1 - y0)) / 2 - y0
    d.text((x + tam * 0.02, y + tam * 0.025), "♞", font=f, fill=OURO_ESC)  # sombra
    d.text((x, y), "♞", font=f, fill=OURO)
    return img

for dens, n in LEGADO.items():
    pasta = f"{RES}/mipmap-{dens}"
    # ícone antigo (quadrado arredondado) e redondo
    for nome, raio in (("ic_launcher.png", n * 0.22), ("ic_launcher_round.png", n / 2)):
        base = Image.new("RGBA", (n, n), (0, 0, 0, 0))
        ImageDraw.Draw(base).rounded_rectangle((0, 0, n - 1, n - 1), radius=raio, fill=FUNDO)
        base.alpha_composite(cavalo(n, 0.62))
        base.save(f"{pasta}/{nome}")
    # frente do ícone adaptativo (108dp, zona segura de 66dp no centro)
    m = int(n * 108 / 48)
    cavalo(m, 0.40).save(f"{pasta}/ic_launcher_foreground.png")

with open(f"{RES}/values/ic_launcher_background.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0E1120</color>\n</resources>\n')
print("icones gerados")
