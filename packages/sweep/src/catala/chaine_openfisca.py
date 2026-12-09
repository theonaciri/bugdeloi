"""Paie 2025 et sorties IR du témoin OpenFisca, à partir des seuls bruts."""
import contextlib
import json
import sys
from importlib.metadata import version

from openfisca_core.simulation_builder import SimulationBuilder
from openfisca_france import CountryTaxBenefitSystem

PAIE = (
    "salaire_de_base", "cotisations_salariales", "complementaire_sante_salarie",
    "csg_deductible_salaire", "csg_imposable_salaire", "crds_salaire",
    "salaire_imposable", "salaire_net",
)
IMPOT = (
    "rni", "ir_brut", "ir_plaf_qf", "decote_gain_fiscal", "ip_net",
    "impot_revenu_restant_a_payer",
)


def calcule(systeme, bruts):
    mois = [f"2025-{m:02d}" for m in range(1, 13)]
    if len(bruts) != len(mois) or any(type(v) is not int or v < 0 for v in bruts):
        raise ValueError("Il faut douze bruts en centimes.")
    salarie = {
        "salaire_de_base": {m: b / 100 for m, b in zip(mois, bruts)},
        "age": dict.fromkeys(mois, 40),
        "statut_marital": dict.fromkeys(mois, "celibataire"),
        "categorie_salarie": dict.fromkeys(mois, "prive_non_cadre"),
        "contrat_de_travail": dict.fromkeys(mois, "temps_plein"),
        "depcom_entreprise": dict.fromkeys(mois, "75056"),
        # Montant hypothétique du contrat collectif, en euros par mois.
        "complementaire_sante_montant": dict.fromkeys(mois, 40),
        "complementaire_sante_part_employeur": dict.fromkeys(mois, 0.5),
    }
    simulation = SimulationBuilder().build_from_entities(systeme, {
        "individus": {"salarie": salarie},
        "familles": {"famille": {"parents": ["salarie"]}},
        "foyers_fiscaux": {"foyer": {"declarants": ["salarie"]}},
        "menages": {"menage": {"personne_de_reference": ["salarie"]}},
    })

    def centimes(variable, periode):
        return round(float(simulation.calculate(variable, periode)[0]) * 100)

    return {
        "paies": [{"mois": m, **{v: centimes(v, m) for v in PAIE}} for m in mois],
        "ir": {v: centimes(v, "2025") for v in IMPOT},
        "parts": float(simulation.calculate("nbptr", "2025")[0]),
    }


if __name__ == "__main__":
    bruts = json.load(sys.stdin)
    versions = {nom: version(nom) for nom in ("OpenFisca-France", "OpenFisca-Core", "numpy")}
    if versions["OpenFisca-France"] != "177.1.4":
        raise ValueError("Version OpenFisca-France différente du verrou C0.9.")
    with contextlib.redirect_stdout(sys.stderr):
        systeme = CountryTaxBenefitSystem()
        resultats = [calcule(systeme, brut) for brut in bruts]
    print(json.dumps({"versions": versions, "resultats": resultats}, allow_nan=False))
