"""Référence de l'article R314-5 (LEGIARTI000006841669), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre4/article_r314-5.catala_fr"


def ref(i):
    # R. 314-5 : bandages métalliques de véhicules à traction animale.
    infraction = i["bandage_métallique_traction_animale"] and i["saillie_surface_contact_sol"]
    return {
        "infraction_bandage_traction": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
