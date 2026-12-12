"""Référence de l'article R413-16 (LEGIARTI000006842206), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre3/section1/article_r413-16.catala_fr"


def ref(i):
    infraction = bool(
        i["véhicule_non_à_moteur"] and i["contrevient_règles_vitesse_maximale"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
