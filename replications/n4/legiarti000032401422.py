"""Référence de l'article R317-11 (LEGIARTI000032401422), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section2/article_r317-11.catala_fr"


def ref(i):
    # R. 317-11 : marquage du poids et des dimensions (> 3,5 t). Remorques agricoles : poids seulement.
    poids = i["poids_total_autorise_t"]
    if poids < 0:
        return None
    ag = i["remorque_agricole"]
    obligation = not i["categorie_exclue_marquage"] and poids > Fraction(7, 2)
    manquement = obligation and (
        not i["indique_poids_vide"]
        or not i["indique_ptac"]
        or (not ag and (not i["indique_ptra"] or not i["indique_dimensions"]))
        or not i["appreciation_en_evidence"]
    )
    infraction = manquement or (obligation and i["arrete_non_respecte"])
    return {
        "obligation_marquage": obligation,
        "manquement_marquage": manquement,
        "infraction_marquage": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
