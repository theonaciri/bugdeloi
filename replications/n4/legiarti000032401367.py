"""Référence de l'article R316-1 (LEGIARTI000032401367), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-1.catala_fr"


def ref(i):
    # R. 316-1 : champ de visibilité. Exclus : TP, et agricoles dont la vitesse maximale n'excède pas 40 km/h.
    v = i["vitesse_maximale_km_h"]
    if v < 0:
        return None
    obligation = (
        i["véhicule_moteur"]
        and not i["tp"]
        and not (i["agricole"] and v <= 40)
    )
    infraction = obligation and not i["appréciation_champ_visibilité_suffisant"]
    return {
        "obligation_visibilité": obligation,
        "infraction_visibilité": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
