"""
Dessins des signaux pour la carte et les fiches, dessinés pour PK Rail d'après la description réglementaire
de chaque signal (forme, couleurs, feux, inscriptions). Aucun dessin n'est repris d'ailleurs.

Usage :
  python3 -I scripts/dessiner_signaux.py <signal_icons.json> <app/public>   planche et fiches des dessins utilisés
  python3 -I scripts/dessiner_signaux.py --liste <fichier.txt>             noms que ce script sait dessiner
  python3 -I scripts/dessiner_signaux.py --apercu <signal_icons.json> <image.png>   tous les dessins, avec leur nom

Produit, dans <app/public>/signaux/ :
  rfn.json, rfn.png, rfn@2x.json, rfn@2x.png   planche MapLibre (images « rfn:<NOM> »)
  fiche/<nom>.png                               dessin en grand pour la fiche d'un signal

Rendu : rsvg-convert (librsvg) ; inscriptions en Roboto condensé gras (paquet de polices Google).
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# ---------- Couleurs ----------
NOIR = '#16181c'
BLANC = '#ffffff'
ETEINT = '#2c3138'
ETEINT_BORD = '#474e58'
FEUX = {'rouge': '#ec1c24', 'jaune': '#ffc000', 'vert': '#11b45a', 'violet': '#a335d6', 'blanc': '#f3f6ff'}
VIOLET_PANNEAU = '#6c2a8e'
BLEU_TVM = '#1b4fb5'
JAUNE_TVM = '#ffd400'

POLICE = 'font-family="Roboto" font-stretch="condensed" font-weight="700"'

TIV = ('TIV D FIXE', 'TIV D MOB', 'TIV R MOB', 'TIVD B FIX', 'TIVD C FIX')
SIMPLES = ('CARRE', 'S', 'A', 'CV', 'D', 'GA', 'ID', 'MIRLITON1', 'Z', 'R', 'CHEVRON BAS', 'CHEVRON HAUT',
           'SECT', 'REV', 'CC EXE', 'CC FIN', 'BP DIS', 'BP EXE', 'BP FIN', 'FIN CAT', 'REP TGV',
           'G', 'LM', 'ARRET', 'ATC', 'SIFFLER', 'APPROETSA')


def slug(name: str) -> str:
    """Même règle que l'appli (lib/signaux.ts)."""
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


# ---------- Briques ----------
def texte(x, y, s, size, fill, ls=0):
    return (f'<text x="{x}" y="{y}" {POLICE} font-size="{size}" fill="{fill}" text-anchor="middle"'
            f' letter-spacing="{ls}">{s}</text>')


def feu(cx, cy, r, couleur=None):
    """Feu allumé (halo, verre, reflet) ou éteint (verre sombre)."""
    if couleur:
        c = FEUX[couleur]
        return (f'<circle cx="{cx}" cy="{cy}" r="{r * 1.32:.2f}" fill="{c}" opacity="0.3"/>'
                f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}"/>'
                f'<circle cx="{cx - r * 0.32:.2f}" cy="{cy - r * 0.32:.2f}" r="{r * 0.3:.2f}" fill="#fff" opacity="0.55"/>')
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{ETEINT}" stroke="{ETEINT_BORD}" stroke-width="1.2"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r * 0.5:.2f}" fill="#22262c"/>')


def cible(x, y, w, h, rx=7):
    """Écran noir à liseré blanc des signaux lumineux."""
    return f'<rect x="{x + 1.5}" y="{y + 1.5}" width="{w - 3}" height="{h - 3}" rx="{rx}" fill="{NOIR}" stroke="{BLANC}" stroke-width="3"/>'


def cible_ronde(cx, cy, r):
    return f'<circle cx="{cx}" cy="{cy}" r="{r - 1.5}" fill="{NOIR}" stroke="{BLANC}" stroke-width="3"/>'


def panneau(fond, bord, x=2, y=2, w=60, h=60, rx=3, epais=3.5):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fond}" stroke="{bord}" stroke-width="{epais}"/>'


def chiffres(n, cx, cy, fill, large=60):
    """Vitesse inscrite, taille selon le nombre de chiffres et la place."""
    size = (34 if len(n) < 3 else 29) * large / 60
    return texte(cx, round(cy + size * 0.36, 1), n, round(size, 1), fill, ls=-0.5 if len(n) == 3 else 0)


# ---------- Signaux lumineux (toile de 128, posés en bas) ----------
def colonne(feux, r=9, pas=22, oeilleton=False):
    """Écran vertical : feux de haut en bas (None = éteint), œilleton blanc éteint en dessous."""
    w = 36
    h = 12 + pas * (len(feux) - 1) + 2 * r + 12 + (14 if oeilleton else 0)
    x, y = 64 - w / 2, 127 - h
    out = [cible(x, y, w, h)]
    cy = y + 6 + r + 6
    for c in feux:
        out.append(feu(64, cy, r, c))
        cy += pas
    if oeilleton:
        out.append(feu(64, cy - pas + r + 10, 4))
    return 128, ''.join(out)


def dessin_simple(nom):
    if nom == 'CARRE':  # deux feux rouges, œilleton éteint
        return colonne([None, 'rouge', None, 'rouge'], oeilleton=True)
    if nom == 'S':  # un feu rouge
        return colonne([None, 'rouge', None])
    if nom == 'CV':  # un feu violet
        return colonne(['violet', None])
    if nom == 'A':  # cible ronde, feu jaune en bas
        cy = 127 - 31
        return 128, cible_ronde(64, cy, 31) + feu(64, cy - 12, 9) + feu(64, cy + 12, 9, 'jaune')
    if nom == 'D':  # cible ronde, feux jaune et rouge sur la même ligne
        cy = 127 - 31
        return 128, (cible_ronde(64, cy, 31) + feu(52, cy - 7, 8.5, 'jaune') + feu(76, cy - 7, 8.5, 'rouge')
                     + feu(64, cy + 15, 7.5))
    if nom == 'GA':  # bande rouge horizontale lumineuse
        return 128, (cible(28, 98, 72, 29, rx=6) + f'<rect x="36" y="105.5" width="56" height="14" rx="4" fill="{FEUX["rouge"]}" opacity="0.3"/>'
                     + f'<rect x="39" y="108.5" width="50" height="8" rx="3" fill="{FEUX["rouge"]}"/>')
    if nom == 'ID':  # feux blancs horizontaux, comptés depuis la gauche
        return 128, cible(24, 97, 80, 30, rx=8) + feu(44, 112, 7, 'blanc') + feu(64, 112, 7, 'blanc') + feu(84, 112, 7)

    # ---------- Pancartes et tableaux (toile de 64) ----------
    if nom in ('Z', 'R', 'G'):
        return 64, panneau(NOIR, BLANC) + texte(32, 47, nom, 42, BLANC)
    if nom == 'LM':
        return 64, panneau(NOIR, BLANC) + texte(32, 44, 'LM', 33, BLANC, ls=-0.5)
    if nom == 'REV':
        return 64, panneau(NOIR, BLANC) + texte(32, 41, 'REV', 25, BLANC)
    if nom == 'ARRET':
        return 64, panneau(NOIR, BLANC, y=38, h=24) + texte(32, 56.5, 'ARRÊT', 17, BLANC, ls=0.3)
    if nom == 'ATC':
        return 64, (panneau(NOIR, BLANC) + texte(32, 19, 'ARRÊT', 13, BLANC) + texte(32, 32, 'DES TRAINS', 9.5, BLANC)
                    + texte(32, 43, 'DU', 9.5, BLANC) + texte(32, 54, 'CHANTIER', 9.5, BLANC))
    if nom == 'SIFFLER':
        return 64, panneau(NOIR, BLANC, x=17, w=30) + texte(32, 48, 'S', 44, BLANC)
    if nom == 'SECT':
        return 64, panneau(BLANC, NOIR) + texte(32, 28, 'SECT.', 17, NOIR) + texte(32, 48, 'à … m', 15, NOIR)
    if nom == 'APPROETSA':
        return 64, panneau(BLANC, NOIR) + texte(32, 28, 'GARE', 17, NOIR) + texte(32, 48, 'à … m', 15, NOIR)
    if nom == 'MIRLITON1':  # une bande noire oblique sur fond blanc
        return 64, ('<clipPath id="m"><rect x="21" y="2" width="22" height="60"/></clipPath>'
                    + panneau(BLANC, NOIR, x=21, w=22, rx=1.5, epais=2.5)
                    + f'<polygon points="21,47 43,25 43,36 21,58" fill="{NOIR}" clip-path="url(#m)"/>')
    if nom in ('CHEVRON BAS', 'CHEVRON HAUT'):
        pts = '13,21 32,41 51,21' if nom == 'CHEVRON BAS' else '13,43 32,23 51,43'
        return 64, panneau(BLANC, NOIR) + f'<polyline points="{pts}" fill="none" stroke="{NOIR}" stroke-width="9" stroke-linejoin="miter"/>'
    if nom == 'CC EXE':  # « U » coupé : courant coupé
        return 64, (panneau(NOIR, BLANC) + f'<path d="M16 15h8v26h6v7H16zM48 15h-8v26h-6v7h14z" fill="{BLANC}"/>')
    if nom == 'CC FIN':  # « U » fermé : reprise du courant
        return 64, panneau(NOIR, BLANC) + f'<path d="M16 15h8v26h16V15h8v33H16z" fill="{BLANC}"/>'
    if nom == 'BP DIS':  # annonce : deux bandes horizontales
        return 64, panneau(NOIR, BLANC) + f'<rect x="13" y="21" width="38" height="7" fill="{BLANC}"/><rect x="13" y="36" width="38" height="7" fill="{BLANC}"/>'
    if nom == 'BP EXE':  # exécution : bande horizontale
        return 64, panneau(NOIR, BLANC) + f'<rect x="11" y="28" width="42" height="8" fill="{BLANC}"/>'
    if nom == 'BP FIN':  # fin : bande verticale
        return 64, panneau(NOIR, BLANC) + f'<rect x="28" y="11" width="8" height="42" fill="{BLANC}"/>'
    if nom == 'FIN CAT':  # bande horizontale blanche sur fond violet
        return 64, panneau(VIOLET_PANNEAU, BLANC) + f'<rect x="9" y="28" width="46" height="8" fill="{BLANC}"/>'
    if nom == 'REP TGV':  # fond bleu, triangle jaune liseré de blanc tourné vers la voie
        return 64, (panneau(BLEU_TVM, BLANC) + f'<polygon points="15,15 51,32 15,49" fill="{JAUNE_TVM}" stroke="{BLANC}"'
                    ' stroke-width="3" stroke-linejoin="round"/>')
    raise KeyError(nom)


def dessin_tiv(base, n):
    if base == 'TIV D FIXE':  # carré, chiffres noirs sur fond blanc
        return 64, panneau(BLANC, NOIR) + (chiffres(n, 32, 32, NOIR) if n else '')
    if base == 'TIV R MOB':  # carré, chiffres blancs sur fond noir
        return 64, panneau(NOIR, BLANC) + (chiffres(n, 32, 32, BLANC) if n else '')
    if base == 'TIV D MOB':  # losange, chiffres noirs sur fond blanc
        forme = f'<polygon points="32,2.5 61.5,32 32,61.5 2.5,32" fill="{BLANC}" stroke="{NOIR}" stroke-width="3.5" stroke-linejoin="round"/>'
        return 64, forme + (chiffres(n, 32, 32, NOIR, large=42) if n else '')
    if base == 'TIVD B FIX':  # demi-cercle tourné vers le bas (« bol »)
        forme = f'<path d="M2.5 25h59v8a29.5 29.5 0 0 1-59 0z" fill="{BLANC}" stroke="{NOIR}" stroke-width="3.5" stroke-linejoin="round"/>'
        return 64, forme + (chiffres(n, 32, 40, NOIR, large=50) if n else '')
    if base == 'TIVD C FIX':  # demi-cercle tourné vers le haut (« casque »)
        forme = f'<path d="M2.5 61.5v-8a29.5 29.5 0 0 1 59 0v8z" fill="{BLANC}" stroke="{NOIR}" stroke-width="3.5" stroke-linejoin="round"/>'
        return 64, forme + (chiffres(n, 32, 46, NOIR, large=50) if n else '')
    raise KeyError(base)


def dessin(nom):
    m = re.fullmatch(r'(' + '|'.join(TIV) + r')(?: (\d{1,3}))?', nom)
    return dessin_tiv(m.group(1), m.group(2) or '') if m else dessin_simple(nom)


def svg(nom):
    size, body = dessin(nom)
    return size, f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}">{body}</svg>'


def rendre(nom, ratio, tmp):
    size, code = svg(nom)
    src = Path(tmp) / f'{slug(nom)}.svg'
    src.write_text(code)
    out = Path(tmp) / f'{slug(nom)}@{ratio}.png'
    subprocess.run(['rsvg-convert', '-w', str(size * ratio), '-h', str(size * ratio), '-o', str(out), str(src)], check=True)
    return Image.open(out).convert('RGBA')


def planche(names, ratio, tmp, out_dir, suffix):
    """Planche MapLibre : rangées successives, les plus hauts d'abord."""
    crops = [(n, rendre(n, ratio, tmp)) for n in names]
    width = 16 * 64 * ratio
    x = y = row_h = 0
    places = {}
    for n, im in sorted(crops, key=lambda c: (-c[1].height, c[0])):
        if x + im.width > width:
            x, y, row_h = 0, y + row_h, 0
        places[n] = (x, y, im)
        x += im.width
        row_h = max(row_h, im.height)
    sheet = Image.new('RGBA', (width, y + row_h), (0, 0, 0, 0))
    index = {}
    for n, (px, py, im) in sorted(places.items()):
        sheet.paste(im, (px, py))
        index[n] = {'x': px, 'y': py, 'width': im.width, 'height': im.height, 'pixelRatio': ratio}
    if out_dir:
        sheet.save(out_dir / f'rfn{suffix}.png', optimize=True)
        json.dump(index, open(out_dir / f'rfn{suffix}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    return crops


def fiche(im):
    """Recadré sur le dessin, hauteur limitée à 240 px."""
    box = im.getchannel('A').getbbox()
    if box:
        pad = 6
        im = im.crop((max(box[0] - pad, 0), max(box[1] - pad, 0), min(box[2] + pad, im.width), min(box[3] + pad, im.height)))
    if im.height > 240:
        im = im.resize((round(im.width * 240 / im.height), 240), Image.LANCZOS)
    return im


def main():
    args = sys.argv[1:]
    if args[0] == '--liste':
        speeds = range(5, 325, 5)
        noms = list(SIMPLES) + [b for b in TIV] + [f'{b} {v}' for b in TIV for v in speeds]
        Path(args[1]).write_text('# Dessins que sait faire scripts/dessiner_signaux.py (vitesses de 5 en 5 jusqu\'à 320).\n'
                                 + '\n'.join(noms) + '\n')
        print(f'{len(noms)} noms → {args[1]}')
        return
    if args[0] == '--apercu':
        names = json.load(open(args[1]))
        with tempfile.TemporaryDirectory() as tmp:
            ims = [(n, fiche(rendre(n, 3, tmp))) for n in names]
        cols, cw, ch = 8, 150, 215
        rows = (len(ims) + cols - 1) // cols
        out = Image.new('RGB', (cols * cw, rows * ch), '#e9edf2')
        d = ImageDraw.Draw(out)
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
        for i, (n, im) in enumerate(ims):
            x, y = (i % cols) * cw, (i // cols) * ch
            im = im.copy()
            im.thumbnail((cw - 20, ch - 40))
            out.paste(im, (x + (cw - im.width) // 2, y + 8 + (ch - 40 - im.height)), im)
            d.text((x + cw // 2, y + ch - 18), n, fill='#222', font=font, anchor='mm')
        out.save(args[2])
        print(f'{len(ims)} dessins → {args[2]}')
        return
    names = json.load(open(args[0]))
    for n in names:
        dessin(n)  # nom inconnu : erreur tout de suite
    assert len({slug(n) for n in names}) == len(names), 'deux dessins auraient le même fichier'
    out_dir = Path(args[1]) / 'signaux'
    (out_dir / 'fiche').mkdir(parents=True, exist_ok=True)
    for old in (out_dir / 'fiche').glob('*.png'):
        old.unlink()
    with tempfile.TemporaryDirectory() as tmp:
        planche(names, 1, tmp, out_dir, '')
        planche(names, 2, tmp, out_dir, '@2x')
        for n, im in planche(names, 3, tmp, None, ''):
            fiche(im).save(out_dir / 'fiche' / f'{slug(n)}.png', optimize=True)
    print(f'{len(names)} dessins → {out_dir}')


if __name__ == '__main__':
    main()
