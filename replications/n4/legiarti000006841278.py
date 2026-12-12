"""Référence de l'article R121-1 (LEGIARTI000006841278), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre1/titre2/chapitre1/article_r121-1.catala_fr"


def ref(i):
    """R121-1 : instructions de vitesse incompatibles données à un conducteur routier."""
    return {
        "contravention_5e_classe_encourue": bool(
            i["employeur_de_conducteur_routier"]
            and not i["employeur_de_conducteurs_intérêt_général_en_urgence"]
            and i["instruction_incompatible_avec_vitesses_maximales"]
            and i["instruction_donnée_directement_ou_indirectement"]
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
