"""Référence de l'article R327-5 (LEGIARTI000049692416), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre7/article_r327-5.catala_fr"


def ref(i):
    maintien = bool(i["certificat_retiré_ou_interdiction"] and i["maintenu_en_circulation"])
    return {
        "infraction_maintien_circulation": maintien,
        "infraction_assureur": bool(i["assureur_cession_non_déclarée"]),
        "infraction_professionnel": bool(i["professionnel_non_déclaré"]),
        "immobilisation_possible": maintien,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
