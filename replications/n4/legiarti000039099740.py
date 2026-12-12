"""Référence de l'article L224-17 (LEGIARTI000039099740), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre4/article_l224-17.catala_fr"


def ref(i):
    # Texte : refus de restituer le permis suspendu, annulé ou retenu : 2 ans et 4 500 € ;
    # si suite à suspension ou rétention : suspension et annulation de 3 ans, moitié des points.
    infraction = bool(i["refus_restitution_suspension_annulation"] or i["refus_restitution_retention"])
    suite = bool(infraction and i["suite_suspension_ou_retention"])
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 24 if infraction else 0,
        "amende": Fraction(4500) if infraction else Fraction(0),
        "peines_complementaires_eligibles": infraction,
        "suspension_et_annulation_3_ans": suite,
        "reduction_moitie_points": suite,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
