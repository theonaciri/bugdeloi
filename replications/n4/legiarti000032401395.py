"""Référence de l'article R316-7 (LEGIARTI000032401395), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-7.catala_fr"


def ref(i):
    # R. 316-7 : organes de direction. Exclus : agricoles ≤ 40 km/h et travaux publics, pour le II.
    v = i["vitesse_maximale_km_h"]
    if v < 0:
        return None
    exclu = (i["vehicule_agricole"] and v <= 40) or i["travaux_publics"]
    manquement = (
        i["direction_hydraulique_ou_electrique"]
        and not exclu
        and i["appreciation_controle_perdu_en_defaillance"]
    )
    infraction = i["appreciation_solidite_insuffisante"] or manquement
    return {
        "exclu_controle_defaillance": exclu,
        "manquement_controle_defaillance": manquement,
        "infraction_direction": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
