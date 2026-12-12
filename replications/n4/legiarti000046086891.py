"""Référence de l'article R321-4 (LEGIARTI000046086891), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre1/section1/article_r321-4.catala_fr"


def ref(i):
    # R. 321-4 : véhicules, éléments et dispositifs sans réception ou non conformes.
    inf_vente_vehicule = i["action_vente_vehicule"] and not i["vehicule_avec_reception"]
    inf_circulation = i["vehicule_moteur_ou_remorque_circule"] and not i["vehicule_avec_reception"]
    inf_vente_dispositif = (
        i["action_vente_dispositif"] and i["dispositif_non_conforme"] and i["agrement_impose"]
    )
    inf_usage = i["usage_dispositif"] and i["dispositif_non_conforme"] and i["agrement_impose"]
    recidive = i["recidive"] and inf_vente_vehicule
    return {
        "infraction_vente_sans_reception": inf_vente_vehicule,
        "infraction_circulation_sans_reception": inf_circulation,
        "infraction_vente_dispositif": inf_vente_dispositif,
        "infraction_usage_dispositif": inf_usage,
        "recidive_reprimee": recidive,
        "immobilisation_possible": (inf_circulation or inf_usage) and i["appreciation_immobilisation_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
