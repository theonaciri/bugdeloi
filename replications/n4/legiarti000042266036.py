"""Référence de l'article R312-19 (LEGIARTI000042266036), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section3/article_r312-19.catala_fr"


def ref(i):
    # II : chargement débordant le contour doit être solidement amarré ; pièces longues amarrées.
    # III : accessoires mobiles ou flottants ne sortent pas du contour ni ne traînent (lecture : appliqué aux seuls mobiles).
    # Immobilisation : le texte (V) la prévoit en cas d'infraction, sans condition de niveau.
    mal_amarre = bool(i["dépasse_contour"]) and not bool(i["solidement_amarré"])
    pieces = bool(i["pièce_grande_longueur_mal_amarrée"])
    acc = bool(i["accessoire_mobile_ou_flottant"]) and (
        bool(i["accessoire_sort_contour"]) or bool(i["accessoire_traîne_sol"])
    )
    infraction = mal_amarre or pieces or acc
    return {
        "infraction_chargement": infraction,
        "sanction_troisième_classe": infraction,
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
