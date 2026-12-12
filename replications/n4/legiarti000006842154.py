"""Référence de l'article R412-31 (LEGIARTI000006842154), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section5/article_r412-31.catala_fr"


def ref(i):
    infraction = bool(
        i["feu_jaune_fixe"]
        and not i["arrêt_effectué"]
        and not i["appréciation_arrêt_impossible_sécurité_suffisante"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
