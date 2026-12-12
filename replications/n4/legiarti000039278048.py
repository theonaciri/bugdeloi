"""Référence de l'article R316-6 (LEGIARTI000039278048), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-6.catala_fr"


def ref(i):
    # R. 316-6 : systèmes de vision indirecte vers l'arrière.
    if i["vehicule_exclu_vision_indirecte"]:
        return {"manquement_vision_indirecte": False, "infraction_vision_indirecte": False}
    manquement = (
        not i["systemes_vision_indirecte_installes"]
        or i["appreciation_vision_arriere_insuffisante"]
        or i["appreciation_angle_mort_notable"]
    )
    infraction = manquement or i["arrete_non_respecte"]
    return {
        "manquement_vision_indirecte": manquement,
        "infraction_vision_indirecte": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
