"""Référence de l'article R315-4 (LEGIARTI000006841675), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre5/article_r315-4.catala_fr"


def ref(i):
    # R. 315-4 : frein ou dispositif d'enrayage pour la traction animale si le relief l'exige.
    infraction = (
        i["traction_animale"]
        and i["appréciation_relief_exige_frein"]
        and not i["frein_ou_enrayage_présent"]
    )
    return {
        "infraction_frein_traction": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
