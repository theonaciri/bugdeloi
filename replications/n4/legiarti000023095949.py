"""Référence de l'article R412-39 (LEGIARTI000023095949), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section6/article_r412-39.catala_fr"


def ref(i):
    aire = i["aire_piétonne_zone_rencontre"]
    manquement_perp = bool(
        not aire and i["hors_intersection"] and not i["traverse_perpendiculairement"]
    )
    manquement_place = bool(
        not aire
        and i["piéton_sur_chaussée_place_ou_intersection"]
        and not i["passage_direct_prévu"]
    )
    return {
        "manquement_traversée_perpendiculaire": manquement_perp,
        "manquement_place_ou_intersection": manquement_place,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
