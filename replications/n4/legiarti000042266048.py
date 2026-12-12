"""Référence de l'article R317-24 (LEGIARTI000042266048), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section6/article_r317-24.catala_fr"


def ref(i):
    # R. 317-24 : aménagement des véhicules destinés au transport de personnes.
    sujet = i["destine_transport_personnes"]
    manquement = (
        i["manquement_solidite_poids_chargement"]
        or i["manquement_nombre_surete_voyageurs"]
        or i["manquement_indication_places_prix"]
        or i["manquement_nom_proprietaire"]
        or i["arrete_relatif_liste_non_respecte"]
    )
    infraction = sujet and manquement
    return {
        "infraction_transport_personnes": infraction,
        "immobilisation_possible": infraction and i["transport_en_commun"] and i["appreciation_immobilisation_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
