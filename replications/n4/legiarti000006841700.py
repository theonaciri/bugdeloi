"""Référence de l'article R317-6-1 (LEGIARTI000006841700), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section1/article_r317-6-1.catala_fr"


def ref(i):
    # Vitesse maximale des véhicules lourds de transport, R. 317-6-1 I.
    ptac = i["ptac_tonnes"]
    vmax = i["vitesse_max_construite_km_h"]
    if ptac < 0 or vmax < 0:
        return None
    tc = i["transport_en_commun_personnes"]
    mise = i["date_premiere_mise_en_circulation"]
    controle = i["date_du_controle"]
    # Transport en commun de 10 t au plus ; autres véhicules de plus de 3,5 t et 12 t au plus.
    poids_ok = (ptac <= 10) if tc else (Fraction("3.5") < ptac <= 12)
    concerne = i["emission_conforme_valeurs_limites"] and mise >= datetime.date(2001, 10, 1) and poids_ok
    # Vitesse limite : 100 km/h (transport en commun), 90 km/h (autres). Manquement constaté à compter du 1er janvier 2007.
    limite = 100 if tc else 90
    manquement = concerne and controle >= datetime.date(2007, 1, 1) and vmax > limite
    return {
        "vehicule_concerne": concerne,
        "manquement_vitesse_2007": manquement,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
