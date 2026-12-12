"""Référence de l'article L233-1-1 (LEGIARTI000045071436), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre3/chapitre3/article_l233-1-1.catala_fr"


def ref(i):
    # Texte : 5 ans et 75 000 € ; 7 ans et 100 000 € si les personnes de l'article L. 233-1 I sont exposées ;
    # annulation de plein droit ; moitié des points.
    infraction = bool(i["faits_233_1_commis"] and i["circonstances_risque_mort_ou_mutilation"])
    aggravee = bool(infraction and i["risque_pour_agents_l233_1"])
    confiscation = bool(
        infraction
        and i["proprietaire_ou_libre_disposition"]
        and not i["decision_motivee_non_confiscation"]
    )
    if aggravee:
        emprisonnement = 84
        amende = Fraction(100000)
    elif infraction:
        emprisonnement = 60
        amende = Fraction(75000)
    else:
        emprisonnement = 0
        amende = Fraction(0)
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": emprisonnement,
        "amende": amende,
        "confiscation_obligatoire": confiscation,
        "annulation_de_plein_droit": infraction,
        "reduction_moitie_points": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
