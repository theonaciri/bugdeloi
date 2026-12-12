"""Référence de l'article L234-16 (LEGIARTI000039099674), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre4/article_l234-16.catala_fr"


def ref(i):
    # Texte : contravention à l'interdiction : 2 ans et 4 500 € ; interdiction 5 ans ; annulation 3 ans ;
    # confiscation obligatoire en récidive sauf décision motivée.
    delit = bool(i["contrevient_interdiction"])
    confiscation = bool(
        delit
        and i["est_recidiviste"]
        and i["est_proprietaire_vehicule"]
        and not i["decision_motivee_ne_pas_confisquer"]
    )
    return {
        "delit": delit,
        "emprisonnement_ans": 2 if delit else 0,
        "amende": Fraction(4500) if delit else Fraction(0),
        "interdiction_vehicules_plafond_ans": 5 if delit else 0,
        "annulation_permis_plafond_ans": 3 if delit else 0,
        "tig_encourue": delit,
        "confiscation_obligatoire": confiscation,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
