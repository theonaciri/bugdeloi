"""Référence de l'article R316-5 (LEGIARTI000039278051), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-5.catala_fr"


def ref(i):
    # R. 316-5 : dispositif de marche arrière pour les véhicules à moteur de plus de 350 kg à vide.
    p = i["poids_a_vide_kg"]
    if p < 0:
        return None
    obligation = not i["vehicule_exclu_marche_arriere"] and p > 350
    infraction = obligation and not i["dispositif_marche_arriere"]
    return {
        "obligation_marche_arriere": obligation,
        "infraction_marche_arriere": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
