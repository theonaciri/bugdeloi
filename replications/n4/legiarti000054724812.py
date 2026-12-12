"""Référence de l'article L237-1 (LEGIARTI000054724812), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre7/article_l237-1.catala_fr"


def ref(i):
    # Texte : ivresse manifeste ou usage manifeste de stupéfiants ou substances : 3 ans et 9 000 € ;
    # 5 ans et 15 000 € si le 1° est cumulé avec le 2° ou 3°. Moitié des points.
    delit = bool(
        i["conduit_ou_accompagne"]
        and (i["ivresse_manifeste"] or i["usage_stupefiants_manifeste"] or i["substances_psychoactives_manifeste"])
    )
    combine = bool(
        delit
        and i["ivresse_manifeste"]
        and (i["usage_stupefiants_manifeste"] or i["substances_psychoactives_manifeste"])
    )
    if combine:
        emprisonnement = 5
        amende = Fraction(15000)
    elif delit:
        emprisonnement = 3
        amende = Fraction(9000)
    else:
        emprisonnement = 0
        amende = Fraction(0)
    return {
        "delit": delit,
        "emprisonnement_ans": emprisonnement,
        "amende": amende,
        "immobilisation_prescrite": bool(delit and i["appréciation_immobilisation"]),
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
