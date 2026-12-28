"""Lit dans LEGI les divisions des articles du lot et de ceux qu'ils visent.

curl <archive globale> | python3 -I contexte-extraire.py <lot.json> <dossier des incréments> <sortie.json>
Les archives lues et leurs empreintes SHA-256 sont dans contexte-archives.json.
"""
import json, re, sys, tarfile, glob, os
import xml.etree.ElementTree as ET
LOT, INCREMENTS, SORTIE = sys.argv[1:4]
lot = json.load(open(LOT))['articles']
voulus = {a['legiarti'] for a in lot} | {c['legiarti'] for a in lot for r in a['renvois'] for c in (r['cibles'] or [])}
print('voulus', len(voulus), file=sys.stderr)
trouves = {}
archives = ['-'] + sorted(glob.glob(os.path.join(INCREMENTS, 'LEGI_*.tar.gz')))
for n, arch in enumerate(archives):
    with (tarfile.open(fileobj=sys.stdin.buffer, mode='r|gz') if arch == '-' else tarfile.open(arch, 'r|gz')) as t:
        for m in t:
            if not m.isfile(): continue
            nom = os.path.basename(m.name)
            if nom[:-4] not in voulus or '/article/' not in m.name: continue
            x = ET.fromstring(t.extractfile(m).read())
            meta = x.find('.//META_ARTICLE')
            titres = [e.text.strip() for e in x.find('CONTEXTE').iter('TITRE_TM') if e.text]
            trouves[nom[:-4]] = {
                'num': meta.findtext('NUM'), 'date_debut': meta.findtext('DATE_DEBUT'), 'date_fin': meta.findtext('DATE_FIN'),
                'etat': meta.findtext('ETAT'), 'code': x.findtext('.//CONTEXTE/TEXTE/TITRE_TXT'), 'titres': titres, 'archive': os.path.basename(arch) if arch != '-' else 'Freemium_legi_global_20261108-140000.tar.gz'}
    print(n, os.path.basename(arch), len(trouves), file=sys.stderr, flush=True)
json.dump(trouves, open(SORTIE, 'w'), ensure_ascii=False, indent=1)
print('absents', sorted(voulus - set(trouves)), file=sys.stderr)
