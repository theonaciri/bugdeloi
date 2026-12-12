"""Référence de l'article L221-2-1 (LEGIARTI000039099776), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre1/article_l221-2-1.catala_fr"


def ref(i):
    # Texte : 5 ans d'emprisonnement et 75 000 € d'amende ; confiscation obligatoire sauf décision motivée.
    infraction = bool(i["conduit_sans_permis_correspondant"] and i["usage_permis_faux_ou_falsifie"])
    confiscation = bool(
        infraction
        and i["vehicule_du_condamne"]
        and not i["dispense_motivee"]
    )
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 60 if infraction else 0,
        "amende": Fraction(75000) if infraction else Fraction(0),
        "confiscation_obligatoire": confiscation,
        "peines_complementaires_eligibles": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
