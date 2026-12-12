"""Référence de l'article R316-4 (LEGIARTI000042266012), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre6/article_r316-4.catala_fr"


def ref(i):
    # R. 316-4 : essuie-glace et lave-glace du pare-brise.
    if i["categorie_exemptee"]:
        return {
            "manquement_essuie_glace": False,
            "manquement_lave_glace": False,
            "infraction_pare_brise": False,
            "immobilisation_possible": False,
        }
    manque_essuie = (not i["essuie_glace_present"]) or i["appreciation_essuie_glace_insuffisant"]
    manque_lave = not i["lave_glace_present"]
    infraction = manque_essuie or manque_lave or i["arrete_non_respecte"]
    return {
        "manquement_essuie_glace": manque_essuie,
        "manquement_lave_glace": manque_lave,
        "infraction_pare_brise": infraction,
        "immobilisation_possible": infraction and i["appreciation_immobilisation_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
