"""Lit dans LEGI les divisions des articles du lot et de ceux qu'ils visent, et écrit la trace.

curl <archive globale> | python3 -I contexte-extraire.py <dossier des incréments> <contexte-trace.json>

Les archives attendues et leurs empreintes SHA-256 sont dans contexte-archives.json. Une archive
absente, en trop ou différente, ou un article introuvable, arrête le script sans rien écrire.
"""
import hashlib
import json
import os
import re
import sys
import tarfile
import xml.etree.ElementTree as ET

ICI = os.path.dirname(os.path.abspath(__file__))
INCREMENTS, SORTIE = sys.argv[1:3]
with open(os.path.join(ICI, 'lot.json')) as f:
    lot = json.load(f)['articles']
voulus = {a['legiarti'] for a in lot} | {c['legiarti'] for a in lot for r in a['renvois'] for c in (r['cibles'] or [])}
with open(os.path.join(ICI, 'contexte-archives.json')) as f:
    empreintes = json.load(f)['sha256']
globales = [n for n in empreintes if n.startswith('Freemium_')]
increments = sorted(n for n in empreintes if n.startswith('LEGI_'))
presents = sorted(n for n in os.listdir(INCREMENTS) if n.startswith('LEGI_') and n.endswith('.tar.gz'))
if len(globales) != 1 or presents != increments:
    sys.exit(f'archives attendues et présentes différentes : {sorted(set(presents) ^ set(increments))}')


class Lecteur:
    """Calcule l'empreinte de ce qui est lu."""

    def __init__(self, flux):
        self.flux, self.sha = flux, hashlib.sha256()

    def read(self, n=-1):
        bloc = self.flux.read(n)
        self.sha.update(bloc)
        return bloc


trouves = {}


def lire(flux, nom_archive):
    lecteur = Lecteur(flux)
    with tarfile.open(fileobj=lecteur, mode='r|gz') as t:
        for m in t:
            nom = os.path.basename(m.name)
            if not m.isfile() or nom[:-4] not in voulus or '/article/' not in m.name:
                continue
            x = ET.fromstring(t.extractfile(m).read())
            meta = x.find('.//META_ARTICLE')
            trouves[nom[:-4]] = {
                'id': nom[:-4],
                'code': x.findtext('.//CONTEXTE/TEXTE/TITRE_TXT'),
                'num': meta.findtext('NUM'),
                'date_debut': meta.findtext('DATE_DEBUT'),
                'date_fin': meta.findtext('DATE_FIN'),
                'etat': meta.findtext('ETAT'),
                'titres': [e.text.strip() for e in x.find('CONTEXTE').iter('TITRE_TM') if e.text],
                'archive': nom_archive,
            }
    while lecteur.read(1 << 20):
        pass
    if lecteur.sha.hexdigest() != empreintes[nom_archive]:
        sys.exit(f'empreinte différente : {nom_archive}')
    print(nom_archive, len(trouves), file=sys.stderr, flush=True)


lire(sys.stdin.buffer, globales[0])
for n in increments:
    with open(os.path.join(INCREMENTS, n), 'rb') as f:
        lire(f, n)
absents = sorted(voulus - set(trouves))
if absents:
    sys.exit(f'articles introuvables : {absents}')
lignes = sorted(trouves.values(), key=lambda r: (r['code'], r['num'], r['date_debut'], r['id']))
with open(SORTIE, 'w') as f:
    json.dump(lignes, f, ensure_ascii=False, indent=2)
    f.write('\n')
