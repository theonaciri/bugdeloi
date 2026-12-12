"""Référence de l'article L235-1 (LEGIARTI000054724851), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre5/article_l235-1.catala_fr"


def ref(i):
    # Texte : usage de stupéfiants : 3 ans et 9 000 € ; 5 ans et 15 000 € si l'état alcoolique du code est aussi atteint.
    # Réduction des points : moitié (stupéfiants seuls), trois quarts (cumul avec l'alcool).
    stup = bool(i["conduit_ou_accompagne"] and i["usage_stupefiants_analyse"])
    combine = bool(stup and i["seuil_alcool_du_code_atteint"])
    if combine:
        emprisonnement = 5
        amende = Fraction(15000)
        reduction = 75
    elif stup:
        emprisonnement = 3
        amende = Fraction(9000)
        reduction = 50
    else:
        emprisonnement = 0
        amende = Fraction(0)
        reduction = 0
    confiscation = bool(
        combine
        and i["est_proprietaire_vehicule"]
        and not i["decision_motivee_ne_pas_confisquer"]
    )
    return {
        "delit_stupefiants": stup,
        "delit_stupefiants_alcool": combine,
        "emprisonnement_ans": emprisonnement,
        "amende": amende,
        "suspension_plafond_ans": 5 if stup else 0,
        "confiscation_obligatoire": confiscation,
        "immobilisation_prescrite": bool(stup and i["appréciation_immobilisation"]),
        "reduction_points_pour_cent": reduction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
