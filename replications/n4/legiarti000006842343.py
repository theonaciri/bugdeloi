"""Référence de l'article R431-10 (LEGIARTI000006842343), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre1/article_r431-10.catala_fr"


def ref(i):
    cycle = bool(i["conducteur_cycle"])
    cyclo = bool(i["conducteur_cyclomoteur"])
    trottoir = bool(
        (cycle or cyclo)
        and i["hors_agglomeration"]
        and i["route_pavee_ou_refection"]
        and i["sans_remorque_ni_side_car"]
    )
    sur_trottoir = bool(trottoir and i["circule_sur_trottoir"])
    manquement = bool(
        sur_trottoir
        and (
            (i["rencontre_pieton"] and not i["allure_du_pas"])
            or (i["au_droit_habitations"] and not i["reduit_vitesse"])
        )
    )
    return {
        "trottoir_autorise": trottoir,
        "manquement_allure_vitesse": manquement,
        "contravention_deuxieme_classe": bool(cycle and manquement),
        "contravention_quatrieme_classe": bool(cyclo and manquement),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
