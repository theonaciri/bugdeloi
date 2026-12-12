"""Référence de l'article L224-18 (LEGIARTI000039099731), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre4/article_l224-18.catala_fr"


def ref(i):
    # Texte : fausse déclaration pour obtenir un permis : 2 ans et 4 500 € ; moitié des points.
    infraction = bool(i["fausse_declaration_obtention_ou_tentative"])
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 24 if infraction else 0,
        "amende": Fraction(4500) if infraction else Fraction(0),
        "peines_complementaires_eligibles": infraction,
        "reduction_moitie_points": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
