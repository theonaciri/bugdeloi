"""Référence de l'article L236-2 (LEGIARTI000037286092), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre6/article_l236-2.catala_fr"


def ref(i):
    # Texte : incitation, organisation ou promotion des faits : 2 ans et 30 000 €.
    delit = bool(
        i["incitation_directe"]
        or i["organise_rassemblement_faits_ii"]
        or i["promotion_faits_ou_rassemblement"]
    )
    return {
        "delit": delit,
        "emprisonnement_ans": 2 if delit else 0,
        "amende": Fraction(30000) if delit else Fraction(0),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
