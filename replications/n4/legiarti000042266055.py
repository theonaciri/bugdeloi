"""Référence de l'article R317-23-1 (LEGIARTI000042266055), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section6/article_r317-23-1.catala_fr"


def ref(i):
    # R. 317-23-1 : bridage et transformation des cyclomoteurs et EDPM.
    infraction = i["cyclomoteur_ou_edpm"] and (
        i["appreciation_effet_depassement"] or i["transformation_a_cette_fin"]
    )
    return {
        "infraction_bridage": infraction,
        "immobilisation_ou_fourriere_possible": infraction and i["appreciation_immobilisation_justifiee"],
        "confiscation_prononcee": infraction and i["appreciation_confiscation_prononcee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
