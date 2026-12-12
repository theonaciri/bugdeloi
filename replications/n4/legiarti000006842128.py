"""Référence de l'article R412-11 (LEGIARTI000006842128), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-11.catala_fr"


def ref(i):
    infraction = bool(
        i["en_agglomération"]
        and i["transport_en_commun_quitte_arrêt_signalé"]
        and i["appréciation_ralentissement_nécessaire"]
        and not i["ralentissement_ou_arrêt_effectué"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
