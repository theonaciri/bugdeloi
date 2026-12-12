"""Référence de l'article R313-25 (LEGIARTI000032401362), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-25.catala_fr"


def ref(i):
    # Feux de même fonction utilisés ensemble : symétrie, même couleur et intensité ; pas d'intensité variable
    # (sauf indicateurs, feux arrière de position, stop, brouillard arrière, détresse).
    deux = bool(i["deux_feux_même_fonction"])
    infraction = bool(i["feu_intensité_variable_non_exempté"]) or (
        deux and (not bool(i["placés_symétriquement"]) or not bool(i["même_couleur_intensité"]))
    )
    return {
        "infraction_feux_symétrie": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
