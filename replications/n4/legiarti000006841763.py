"""Référence de l'article R321-16 (LEGIARTI000006841763), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre1/section3/article_r321-16.catala_fr"


def ref(i):
    # R. 321-16 : nouvelle réception après transformations notables.
    obligation = i["vehicule_isole_ou_element"] and i["transformation_notable_arrete"]
    manquement = obligation and not i["demande_reception_prefet"]
    return {
        "obligation_nouvelle_reception": obligation,
        "manquement_demande_prefet": manquement,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
