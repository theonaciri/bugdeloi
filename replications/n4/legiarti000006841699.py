"""Référence de l'article R317-6 (LEGIARTI000006841699), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section1/article_r317-6.catala_fr"


def ref(i):
    # R. 317-6 : limitation de vitesse à 100 km/h (TC) ou 90 km/h (autres, matières dangereuses).
    ptac = i["ptac_tonnes"]
    v = i["vitesse_max_construite_km_h"]
    if ptac < 0 or v < 0:
        return None
    tc = i["transport_en_commun_personnes"]
    md = i["vehicule_matieres_dangereuses"]
    dpm = i["date_premiere_mise_en_circulation"]
    l100 = tc and ptac > 10 and dpm >= datetime.date(1985, 1, 1)
    l90 = (not tc and ptac > 12 and dpm >= datetime.date(1984, 10, 1)) or (
        md and dpm >= datetime.date(1980, 5, 1)
    )
    limite = 90 if l90 else 100
    return {
        "limite_100_exigee": l100,
        "limite_90_exigee": l90,
        "manquement_limiteur": (l100 or l90) and v > limite,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
