"""Référence de l'article L233-1 (LEGIARTI000054724469), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre3/article_l233-1.catala_fr"


def ref(i):
    # Texte : omission d'obtempérer : 2 ans et 15 000 € ; cumul sans confusion avec les autres infractions ;
    # confiscation obligatoire sauf décision motivée ; moitié des points.
    infraction = bool(i["omission_obtemperer"])
    confiscation = bool(
        infraction
        and i["proprietaire_ou_libre_disposition"]
        and not i["decision_motivee_non_confiscation"]
    )
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 24 if infraction else 0,
        "amende": Fraction(15000) if infraction else Fraction(0),
        "cumul_sans_confusion": bool(infraction and i["autres_infractions_conduite"]),
        "confiscation_obligatoire": confiscation,
        "reduction_moitie_points": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
