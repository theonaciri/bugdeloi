"""Référence de l'article R329-25 (LEGIARTI000041984972), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre9/section7/article_r329-25.catala_fr"


def ref(i):
    decision = i["décision_suspension_ou_retrait_en_vigueur"]
    return {
        "infraction_1": bool(i["échantillon_non_conservé_ou_modifié"]),
        "infraction_2": bool(decision and (i["mise_sur_marché_maintenue"] or i["retrait_rappel_destruction_non_effectué"])),
        "infraction_3": bool(i["état_chiffré_absent_ou_non_à_jour"] or i["déclaration_dématérialisée_absente"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
