"""Référence de l'article R315-2 (LEGIARTI000042266080), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre5/article_r315-2.catala_fr"


def ref(i):
    # R. 315-2 : freinage des véhicules et matériels agricoles et de travaux publics.
    poids = i["poids_total_autorisé_t"]
    if poids < 0:
        return None
    infraction = i["véhicule_agricole_ou_tp"] and not i["conforme_arrêté_freinage"]
    lourd = poids > Fraction(7, 2)
    return {
        "infraction_freinage_agricole": infraction,
        "contravention_quatrième_classe": infraction and lourd,
        "contravention_troisième_classe": infraction and not lourd,
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
