"""Référence de l'article L235-3 (LEGIARTI000054724444), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre5/article_l235-3.catala_fr"


def ref(i):
    # Texte : refus de vérification stupéfiants : 3 ans et 9 000 € ; suspension, annulation et interdictions ;
    # moitié des points.
    delit = bool(i["refus_verification_stupefiants"])
    return {
        "delit": delit,
        "emprisonnement_ans": 3 if delit else 0,
        "amende": Fraction(9000) if delit else Fraction(0),
        "suspension_plafond_ans": 3 if delit else 0,
        "suspension_sans_sursis": delit,
        "annulation_permis_plafond_ans": 3 if delit else 0,
        "interdiction_vehicules_plafond_ans": 5 if delit else 0,
        "stages_encourus": delit,
        "confiscation_encourue": bool(delit and i["est_proprietaire_vehicule"]),
        "reduction_points_moitie": delit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
