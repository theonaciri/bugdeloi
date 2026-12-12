"""Référence de l'article R411-21 (LEGIARTI000006842080), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-21.catala_fr"


def ref(i):
    infraction = bool(i["infraction_barriere_degel"])
    return {
        "contravention_5e_classe": infraction,
        "regime_recidive_132_11": bool(infraction and i["recidive"]),
        "suspension_permis_possible": infraction,
        "suspension_limitee_hors_activite_pro": bool(infraction and i["limitation_prononcee"]),
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
