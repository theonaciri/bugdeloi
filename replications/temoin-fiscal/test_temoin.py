#!/usr/bin/env python3
"""Tests reproductibles du témoin fiscal `noyau_ir` (`replications/temoin-fiscal/`)."""

from __future__ import annotations

import copy
import sys
import unittest
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import temoin  # noqa: E402


class TestTemoinFiscal(unittest.TestCase):
    def test_exact_half_euro_for_repeating_third_44650_couple_2_children(self) -> None:
        inp = {
            "revenuEuros": 44650,
            "situationFamiliale": "ImpositionCommune",
            "agesEnfants": [10, 8],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        exact = temoin.calculer_ir_2025(inp, "sans_arrondi_intermediaire")
        self.assertEqual(exact["parts"], Fraction(3))
        self.assertEqual(exact["bareme"], Fraction(2167, 2))
        etapes = temoin.calculer_ir_2025(inp, "cgi_1657_etapes")
        self.assertEqual(etapes["bareme"], Fraction(1084))
        self.assertEqual(etapes["decote"], Fraction(992))
        self.assertEqual(etapes["cotisation_arrondie"], Fraction(92))
        self.assertEqual(etapes["recouvrement"], Fraction(92))

    def test_decote_is_capped_at_tax_in_all_modes(self) -> None:
        inp_zero = {
            "revenuEuros": 0,
            "situationFamiliale": "Célibataire",
            "agesEnfants": [],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        for mode in (
            "cgi_1657_etapes",
            "cgi_1657_etapes_pair",
            "sans_arrondi_intermediaire",
            "arrondi_centime_par_part",
        ):
            res = temoin.calculer_ir_2025(inp_zero, mode)
            self.assertEqual(res["decote"], Fraction(0), mode)
            self.assertEqual(res["cotisation_arrondie"], Fraction(0), mode)
            self.assertEqual(res["recouvrement"], Fraction(0), mode)

    def test_widow_with_children_uses_cgi_194_and_197_2011_eur_cap(self) -> None:
        inp = {
            "revenuEuros": 88736,
            "situationFamiliale": "Veuf",
            "agesEnfants": [10, 8],
            "appreciationVitSeul": False,
            "domicileFiscal": "Métropole",
        }
        res = temoin.calculer_ir_2025(inp, "cgi_1657_etapes")
        self.assertEqual(res["parts"], Fraction(3))
        self.assertEqual(res["bareme"], Fraction(5933))
        self.assertEqual(res["plafonnement_et_refaction"], Fraction(10943))
        self.assertEqual(res["recouvrement"], Fraction(10943))

    def test_reproduces_c010_recorded_divergences(self) -> None:
        c010 = temoin.executer_temoin()["c010_certificats_consignes"]
        self.assertEqual(c010["total_foyers"], 6)
        self.assertEqual(c010["ecarts_fraction_vs_dgfip_m_consigne"], 0)
        self.assertEqual(c010["ecarts_openfisca_recouvrement"], 1)
        self.assertEqual(c010["ecarts_catala_pre283_recouvrement"], 4)

    def test_tampered_c010_certificate_updates_report(self) -> None:
        orig_loader = temoin.charger_certificats_c010
        certs = copy.deepcopy(orig_loader())
        certs[0]["evidence"]["outputs_a"]["recouvrement"]["dgfip_m"] = 999999
        temoin.charger_certificats_c010 = lambda: certs
        try:
            full = temoin.executer_temoin()
        finally:
            temoin.charger_certificats_c010 = orig_loader
        self.assertEqual(full["c010_certificats_consignes"]["ecarts_fraction_vs_dgfip_m_consigne"], 1)
        self.assertEqual(full["inventaire"]["par_scope"][0]["nature"], "donnee_manquante")

    def test_rejects_out_of_scope_inputs(self) -> None:
        base = {
            "revenuEuros": 29579,
            "situationFamiliale": "Célibataire",
            "domicileFiscal": "Métropole",
            "agesEnfants": [],
        }
        for bad in (
            {"revenuEuros": 29579, "situationFamiliale": "inconnu", "domicileFiscal": "inconnu", "agesEnfants": [21]},
            {**base, "agesEnfants": [18]},
            {**base, "agesEnfants": [10] * 9},
            {**base, "revenuEuros": 17595.49},
            {**base, "revenuEuros": -1},
            {**base, "revenuEuros": True},
            {**base, "agesEnfants": [10]},
            {**base, "agesEnfants": [10], "appreciationVitSeul": False, "chargeExclusive": False},
            {**base, "agesEnfants": [10], "appreciationVitSeul": False, "residenceAlternee": True},
            {**base, "domaine": "af"},
        ):
            with self.assertRaises(ValueError, msg=f"Devrait refuser {bad!r}"):
                temoin.calculer_ir_2025(bad)

    def test_closed_noyau_schema_and_na_separation(self) -> None:
        with self.assertRaises(ValueError):
            temoin.comparer_noyau_live({"protocol": "invalide", "period": 2024, "foyers": []})

        empty_noyau = temoin.comparer_noyau_live(
            {
                "schema": temoin.EXPECTED_NOYAU_SCHEMA,
                "protocol": temoin.EXPECTED_PROTOCOL,
                "arch": "arm64",
                "binarySha256": "deadbeef",
                "period": 2025,
                "totalFoyers": 0,
                "foyers": [],
            },
            expected_binary_sha256="deadbeef",
        )
        inv_empty = temoin.construire_inventaire(empty_noyau, temoin.comparer_c010_consignes())
        self.assertEqual(inv_empty["par_scope"][0]["nature"], "donnee_manquante")
        self.assertEqual(inv_empty["par_millesime"][0]["nature"], "donnee_manquante")

        na_noyau = temoin.comparer_noyau_live(
            {
                "schema": temoin.EXPECTED_NOYAU_SCHEMA,
                "protocol": temoin.EXPECTED_PROTOCOL,
                "arch": "arm64",
                "binarySha256": "deadbeef",
                "period": 2025,
                "totalFoyers": 1,
                "foyers": [
                    {
                        "id": "na-only",
                        "input": {
                            "revenuEuros": 0,
                            "situationFamiliale": "Célibataire",
                            "domicileFiscal": "Métropole",
                            "agesEnfants": [],
                        },
                        "m": {k: None for k in temoin.OUTPUT_KEYS},
                    }
                ],
            },
            expected_binary_sha256="deadbeef",
        )
        self.assertEqual(na_noyau["foyers_comparables"], 0)
        self.assertEqual(na_noyau["foyers_indetermines_m"], 1)
        self.assertEqual(na_noyau["ecarts_par_mode_vs_dgfip_m"]["cgi_1657_etapes"], 0)
        inv_na = temoin.construire_inventaire(na_noyau, temoin.comparer_c010_consignes())
        self.assertEqual(inv_na["par_scope"][0]["nature"], "indéterminé")
        self.assertNotIn("par_arrondi", inv_na)


if __name__ == "__main__":
    unittest.main()
