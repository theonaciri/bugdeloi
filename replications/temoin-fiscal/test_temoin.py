#!/usr/bin/env python3
"""Tests reproductibles du témoin fiscal (`replications/temoin-fiscal/`)."""

from __future__ import annotations

import copy
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import temoin  # noqa: E402


class TestTemoinFiscal(unittest.TestCase):
    def test_decimal_cgi_1657_matches_all_6_recorded_dgfip_m_foyers(self) -> None:
        res = temoin.executer_temoin()
        t = res["temoin_6_foyers"]
        self.assertEqual(t["total_foyers"], 6)
        self.assertEqual(t["concordance_decimal_cgi_1657_etapes_vs_dgfip_m"], 6)
        self.assertEqual(t["ecarts_par_mode_decimal_vs_dgfip_m"]["cgi_1657_etapes"], 0)
        # Les modes alternatifs divergent bien du code M sur au moins un des 6 foyers critiques.
        self.assertGreater(t["ecarts_par_mode_decimal_vs_dgfip_m"]["sans_arrondi_intermediaire"], 0)
        self.assertGreater(t["ecarts_par_mode_decimal_vs_dgfip_m"]["arrondi_centime_par_part"], 0)

    def test_reproduces_historical_pre283_and_openfisca_divergences(self) -> None:
        res = temoin.executer_temoin()
        t = res["temoin_6_foyers"]
        self.assertEqual(t["ecarts_recouvrement_catala_pre283_vs_dgfip_m"], 4)
        self.assertEqual(t["ecarts_recouvrement_openfisca_vs_dgfip_m"], 1)
        by_id = {c["foyer"]: c for c in t["cas"]}
        # C10-68d2cfda5188 : 59 159 € -> 3 317 € (M et Decimal) vs 3 318 € (Catala pré-#283)
        self.assertEqual(by_id["ir-famille-1-1-59159"]["decimal_modes"]["cgi_1657_etapes"]["recouvrement"], "3317")
        self.assertEqual(by_id["ir-famille-1-1-59159"]["decimal_modes"]["arrondi_centime_par_part"]["recouvrement"], "3318")
        # C10-a69680bd0afd : 23 393 € -> 0 € (M et Decimal) vs 61 € (Catala pré-#283)
        self.assertEqual(by_id["ir-celibataire-1-enfant-23393"]["decimal_modes"]["cgi_1657_etapes"]["recouvrement"], "0")
        self.assertEqual(by_id["ir-celibataire-1-enfant-23393"]["decimal_modes"]["arrondi_centime_par_part"]["recouvrement"], "61")
        # C10-f283a2e6bd44 : 29 579 € GMR -> 1 115 € (M et Decimal) vs 1 114 € (Catala pré-#283) vs 1 113 € (OpenFisca)
        self.assertEqual(by_id["ir-gmr-celibataire-29579"]["decimal_modes"]["cgi_1657_etapes"]["recouvrement"], "1115")
        self.assertEqual(by_id["ir-gmr-celibataire-29579"]["openfisca_consigne"]["recouvrement"], 1113)

    def test_inventory_separates_missing_data_and_divergences(self) -> None:
        inv = temoin.executer_temoin()["inventaire"]
        for axis in ("par_scope", "par_millesime", "par_arrondi"):
            natures = {row["nature"] for row in inv[axis]}
            self.assertIn("donnee_manquante", natures, f"{axis} doit distinguer donnee_manquante.")
        self.assertIn("divergence", {row["nature"] for row in inv["par_scope"]})
        self.assertIn("divergence", {row["nature"] for row in inv["par_arrondi"]})

    def test_detects_tampered_expected_value(self) -> None:
        certs = temoin.charger_certificats_c010()
        bad = copy.deepcopy(certs[0])
        bad["evidence"]["outputs_a"]["recouvrement"]["dgfip_m"] = 999999
        res = temoin.calculer_ir_2025(bad["evidence"]["inputs_a"], "cgi_1657_etapes")
        self.assertNotEqual(res["recouvrement"], bad["evidence"]["outputs_a"]["recouvrement"]["dgfip_m"])


if __name__ == "__main__":
    unittest.main()
