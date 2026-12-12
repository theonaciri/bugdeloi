"""Référence de l'article R412-17-1 (LEGIARTI000043734888), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2-bis/article_r412-17-1.catala_fr"


def ref(i):
    infraction = bool(
        i["véhicule_automatisé"]
        and (
            i["appréciation_non_prêt_à_reprendre_la_main"]
            or i["champ_ou_mouvement_réduits"]
            or i["sommation_non_obtempérée"]
            or i["indication_agent_non_respectée"]
            or i["passage_véhicule_intérêt_général_non_facilité"]
            or i["céder_passage_véhicule_prioritaire_non_fait"]
        )
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
