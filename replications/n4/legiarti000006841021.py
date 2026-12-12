"""Référence de l'article L225-7 (LEGIARTI000006841021), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre5/article_l225-7.catala_fr"


def ref(i):
    # Texte : prise du nom d'autrui dans des circonstances ayant pu déterminer un enregistrement au nom de cette personne.
    infraction = bool(i["prise_nom_autre_personne"] and i["circonstances_enregistrement_au_nom_autre"])
    return {
        "infraction_usurpation": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
