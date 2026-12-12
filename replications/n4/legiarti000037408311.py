"""Référence de l'article R412-1-1 (LEGIARTI000037408311), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section1/article_r412-1-1.catala_fr"


def ref(i):
    passagers = i["nombre_de_passagers"]
    places = i["places_assises_certificat"]
    if passagers < 0 or places < 0:
        return None
    infraction = bool(
        not i["dispositions_contraires_applicables"]
        and (passagers > places or i["siège_occupé_par_plusieurs_personnes"])
    )
    return {
        "classe_de_contravention": 4 if infraction else None,
        "réduction_de_points": 3 if infraction and i["est_conducteur"] else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
