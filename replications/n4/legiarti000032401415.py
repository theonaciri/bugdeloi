"""Référence de l'article R317-10 (LEGIARTI000032401415), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section2/article_r317-10.catala_fr"


def ref(i):
    # R. 317-10 : plaque spéciale de réception des véhicules et matériels agricoles.
    obligation = (i["vehicule_ou_materiel_agricole"] and not i["reception_r321_6"]) or (
        i["travaux_publics_soumis_reception"]
    )
    infraction = obligation and not i["plaque_speciale_lieu_date_presente"]
    return {
        "obligation_plaque_speciale": obligation,
        "infraction_plaque_speciale": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
