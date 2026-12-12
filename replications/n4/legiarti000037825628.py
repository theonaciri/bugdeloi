"""Référence de l'article L225-8 (LEGIARTI000037825628), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre5/article_l225-8.catala_fr"


def ref(i):
    # Texte : faux nom ou fausse qualité pour obtenir le relevé d'un tiers, ou obtention de données non prévues.
    infraction = bool(
        (i["faux_nom_ou_qualite"] and i["obtient_releve_tiers"])
        or i["obtient_donnees_non_prevues"]
    )
    return {
        "infraction_acces_frauduleux": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
