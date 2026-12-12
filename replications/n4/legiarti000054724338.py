"""Référence de l'article L224-1 (LEGIARTI000054724338), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre4/article_l224-1.catala_fr"


def ref(i):
    # Texte : retenue à titre conservatoire ; 1° à 4 bis pour le conducteur et l'accompagnateur ;
    # 5° à 9° pour le conducteur seulement ; APJA dans les cas 5° et 7°.
    c1 = bool(i["presomption_alcool"] or i["alcoolemie_etablie_appareil"])
    c2 = bool(i["ivresse_manifeste"] or i["refus_depistage_alcool"])
    c3 = bool(i["depistage_stupefiants_positif"])
    c4 = bool(i["raisons_stupefiants"] or i["refus_verification_stupefiants"])
    c4bis = bool(i["raisons_psychoactives"])
    c5 = bool(i["vehicule_intercepte"] and i["depassement_40_kmh_etabli"])
    c6 = bool(i["accident_mort_ou_dommage"] and i["raisons_infraction_routiere"])
    c7 = bool(i["vehicule_intercepte"] and i["infraction_telephone_simultanee"])
    c8 = bool(i["refus_obtemperer"])
    c9 = bool(i["infraction_236"])
    return {
        "retention_possible": any([c1, c2, c3, c4, c4bis, c5, c6, c7, c8, c9]),
        "retention_accompagnateur_possible": bool(
            i["accompagnateur_eleve"] and (c1 or c2 or c3 or c4 or c4bis)
        ),
        "retention_par_apja_possible": bool(c5 or c7),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
