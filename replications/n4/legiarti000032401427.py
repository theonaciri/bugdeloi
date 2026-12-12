"""Référence de l'article R317-15 (LEGIARTI000032401427), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section3/article_r317-15.catala_fr"


def ref(i):
    # R. 317-15 : dispositif antivol (hors agricoles et TP).
    obligation = not i["agricole_ou_tp"]
    infraction = obligation and (not i["dispositif_antivol_present"] or i["arrete_antivol_viole"])
    return {
        "obligation_antivol": obligation,
        "infraction_antivol": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
