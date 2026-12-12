"""Référence de l'article R411-31 (LEGIARTI000052063353), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section5/article_r411-31.catala_fr"


def ref(i):
    infraction = bool(
        i["contrevient_indications"] and i["mesures_r411_30_mises_en_oeuvre"] and i["occasion_epreuve_sportive"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
