"""Référence de l'article R221-3-17 (LEGIARTI000053304073), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre1/section3/article_r221-3-17.catala_fr"


def ref(i):
    """R221-3-17 : organisation illégale d'épreuves théoriques et infractions associées."""
    return {
        "punissable_amende_5e_classe": bool(
            i["agrement_absent_ou_suspendu"]
            or i["site_non_autorise_ou_suspendu"]
            or (i["personne_examinateur"] and i["supervision_en_infraction_r221_3_10"])
            or i["contrevient_r221_3_14"]
            or i["manquement_r221_3_11_2_a_12"]
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
