"""Référence de l'article R412-49 (LEGIARTI000006842173), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section7/article_r412-49.catala_fr"


def ref(i):
    infraction = bool(
        (
            i["arrêt_ou_stationnement_animal"]
            and i["stationnement_gênant_dangereux_ou_contraire"]
        )
        or i["s_éloigne_du_stationnement_sans_précautions"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 1 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
