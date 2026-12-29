#!/usr/bin/env python3
"""Tests unitaires et d'intégrité des dossiers d'anomalies (`python3 -I -m unittest`).

Vérifie :
- le schéma commun de chaque `dossier.yaml` (et l'absence du champ interdit `verdict`) ;
- le rejet mécanique en cas de citation modifiée, d'empreinte modifiée ou de conclusion invalide ;
- les 5 fonctions indépendantes de contrôle sur XML synthétiques ;
- le rejeu en flux sur les archives officielles DILA locales si elles sont présentes.
"""

from __future__ import annotations

import copy
import hashlib
import os
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import checks  # noqa: E402
import dila_reader  # noqa: E402
import schema  # noqa: E402
import verifier_tous  # noqa: E402


def _make_article(
    lid: str,
    num: str,
    etat: str,
    debut: str,
    fin: str,
    body_html: str,
    *,
    text_id: str = "LEGITEXT000006073189",
    versions: list[tuple[str, str, str, str, str]] | None = None,
    liens: list[tuple[str, str, str]] | None = None,
) -> dila_reader.LegiArticle:
    vers_xml = "".join(
        f'<VERSION etat="{ve}"><LIEN_ART debut="{vd}" etat="{ve}" fin="{vf}" id="{vid}" num="{vn}" origine="LEGI"/></VERSION>'
        for vid, vn, ve, vd, vf in (versions or [(lid, num, etat, debut, fin)])
    )
    liens_xml = "".join(
        f'<LIEN cidtexte="{text_id}" id="{target}" naturetexte="CODE" num="{num}" sens="source" typelien="{tl}">lien</LIEN>'
        for tl, target, _ in (liens or [])
    )
    xml = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f"<ARTICLE><META><META_COMMUN><ID>{lid}</ID><NATURE>Article</NATURE></META_COMMUN>"
        f"<META_SPEC><META_ARTICLE><NUM>{num}</NUM><ETAT>{etat}</ETAT>"
        f"<DATE_DEBUT>{debut}</DATE_DEBUT><DATE_FIN>{fin}</DATE_FIN><TYPE>AUTONOME</TYPE>"
        f"</META_ARTICLE></META_SPEC></META>"
        f'<CONTEXTE><TEXTE cid="{text_id}"><TITRE_TXT id_txt="{text_id}">Code</TITRE_TXT></TEXTE></CONTEXTE>'
        f"<VERSIONS>{vers_xml}</VERSIONS><NOTA><CONTENU/></NOTA>"
        f"<BLOC_TEXTUEL><CONTENU>{body_html}</CONTENU></BLOC_TEXTUEL>"
        f"<LIENS>{liens_xml}</LIENS></ARTICLE>"
    ).encode("utf-8")
    return dila_reader.parse_article_xml(xml, "test.tar.gz", "a" * 64, f"legi/test/{lid}.xml")


def _src_entry(art: dila_reader.LegiArticle, code: str = "CSS", role: str | None = None) -> dict:
    d = {
        "legiarti": art.id,
        "code": code,
        "num": art.num,
        "etat": art.etat,
        "date_debut": art.date_debut,
        "date_fin": art.date_fin,
        "archive": art.archive,
        "archive_sha256": art.archive_sha256,
        "member_path": art.member_path,
        "xml_sha256": art.xml_sha256,
        "text_sha256": art.content_text_sha256,
        "url": f"https://www.legifrance.gouv.fr/codes/article_lc/{art.id}",
    }
    if role:
        d["role"] = role
    return d


def _cit_entry(art: dila_reader.LegiArticle, role: str, extrait: str) -> dict:
    return {
        "legiarti": art.id,
        "role": role,
        "extrait": extrait,
        "extrait_sha256": hashlib.sha256(extrait.encode("utf-8")).hexdigest(),
    }


def _base_dossier(fid: str, ftype: str, verification: str, sources: list[dict], citations: list[dict]) -> dict:
    return {
        "schema": schema.SCHEMA_ID,
        "id": fid,
        "type": ftype,
        "verification": verification,
        "detecteur": "test@1.0.0",
        "famille_agent": "google",
        "modele_agent": "gemini-helium",
        "date_examen": "2026-12-29",
        "sources_officielles": sources,
        "citations_exactes": citations,
        "dates_effet": {"projection": "2026-12-28"},
        "faits_du_cas": ["Fait synthétique de test."],
        "rejeu_detecteur_existant": {
            "commande": "bun packages/sweep/src/cli.ts replay " + fid,
            "code_retour": 0,
            "verdict": "identique",
            "detail": "Test synthétique.",
        },
        "resultat_obtenu": "Résultat obtenu.",
        "resultat_attendu": "Résultat attendu.",
        "source_resultat_attendu": "LEGI XML synthétique.",
        "commande_rejeu": f"python3 -I replications/anomalies/{fid}/rejeu.py",
        "conclusion": "reproduit",
        "motif_conclusion": "Motif synthétique.",
        "distinction_juridique": "Distinction synthétique.",
        "objections_essayees": [
            {"hypothese": "Hypothèse A", "verification": "Vérification A", "resultat": "non_retenue"}
        ],
        "limites": ["Test synthétique uniquement."],
    }


class TestSchemaAndIntegrity(unittest.TestCase):
    def test_all_dossiers_match_schema(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        self.assertGreaterEqual(len(paths), 5, "Au moins 5 dossiers attendus.")
        for p in paths:
            data = schema.load_dossier(p)
            errs = schema.validate_dossier(data, expected_dir_name=p.parent.name)
            self.assertEqual(errs, [], f"{p}: {errs}")

    def test_schema_rejects_verdict_and_bad_conclusion(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        data = copy.deepcopy(schema.load_dossier(paths[0]))
        data["verdict"] = "bug_texte"
        data["conclusion"] = "peut-etre"
        errs = schema.validate_dossier(data)
        self.assertTrue(any("verdict" in e for e in errs))
        self.assertTrue(any("conclusion" in e for e in errs))

    def test_schema_rejects_tampered_citation_hash(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        data = copy.deepcopy(schema.load_dossier(paths[0]))
        data["citations_exactes"][0]["extrait"] += " (modifié)"
        errs = schema.validate_dossier(data)
        self.assertTrue(any("extrait_sha256" in e for e in errs))

    def test_checker_rejects_tampered_xml_hash_and_missing_quote(self) -> None:
        art = _make_article(
            "LEGIARTI000000000001",
            "L412-5",
            "VIGUEUR",
            "2016-12-11",
            "2999-01-01",
            "<p>Disposition applicable jusqu'au 31 décembre 2018.</p>",
        )
        d = _base_dossier(
            "F-2026-9999",
            "CADUC",
            "caduc_date",
            [_src_entry(art, "CCONS")],
            [_cit_entry(art, "citant", "jusqu'au 31 décembre 2018")],
        )
        self.assertTrue(checks.check_caduc_date(d, {art.id: art})["ok"])

        d_bad_sha = copy.deepcopy(d)
        d_bad_sha["sources_officielles"][0]["xml_sha256"] = "0" * 64
        res_sha = checks.check_caduc_date(d_bad_sha, {art.id: art})
        self.assertFalse(res_sha["ok"])
        self.assertTrue(any("xml_sha256" in e for e in res_sha["errors"]))

        d_bad_text = copy.deepcopy(d)
        d_bad_text["sources_officielles"][0]["text_sha256"] = "f" * 64
        self.assertFalse(checks.check_caduc_date(d_bad_text, {art.id: art})["ok"])

        d_bad_cit = copy.deepcopy(d)
        fake = "jusqu'au 31 décembre 2019"
        d_bad_cit["citations_exactes"][0] = _cit_entry(art, "citant", fake)
        res_cit = checks.check_caduc_date(d_bad_cit, {art.id: art})
        self.assertFalse(res_cit["ok"])
        self.assertTrue(any("verbatim" in e for e in res_cit["errors"]))


class TestIndependentCheckers(unittest.TestCase):
    def test_numero_reutilise_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000101", "R7123-21", "VIGUEUR", "2008-05-01", "2999-01-01",
            "<p>Calculé sur les déclarations de l'article R. 243-14 du code de la sécurité sociale.</p>",
            text_id="LEGITEXT000006072050",
        )
        old = _make_article(
            "LEGIARTI000000000102", "R243-14", "ABROGE", "1990-12-01", "2016-11-24",
            "<p>Tout employeur adresse chaque année une déclaration nominative des rémunérations.</p>",
        )
        new = _make_article(
            "LEGIARTI000000000103", "R243-14", "VIGUEUR", "2020-01-01", "2999-01-01",
            "<p>Les pénalités sont exclusives de toute autre sanction administrative similaire.</p>",
        )
        d = _base_dossier(
            "F-2026-9901", "REF_MORTE", "numero_reutilise",
            [_src_entry(src, "CT"), _src_entry(old, "CSS"), _src_entry(new, "CSS")],
            [
                _cit_entry(src, "citant", "article R. 243-14"),
                _cit_entry(old, "cible_origine", "déclaration nominative"),
                _cit_entry(new, "cible_actuelle", "pénalités sont exclusives"),
            ],
        )
        res = checks.check_numero_reutilise(d, {src.id: src, old.id: old, new.id: new})
        self.assertTrue(res["ok"], res["errors"])
        self.assertEqual(res["conclusion"], "reproduit")

    def test_subdivision_absente_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000201", "L861-5", "ABROGE_DIFF", "2022-12-25", "2222-02-22",
            "<p>Recours en application du 3° de l'article L. 142-8.</p>",
        )
        prev = _make_article(
            "LEGIARTI000000000202", "L142-8", "MODIFIE", "2019-01-01", "2020-01-01",
            "<p>Le juge connaît :</p><p>1° A ;</p><p>2° B ;</p><p>3° C.</p>",
        )
        curr = _make_article(
            "LEGIARTI000000000203", "L142-8", "VIGUEUR", "2020-01-01", "2999-01-01",
            "<p>Le juge connaît :</p><p>1° A ;</p><p>2° B.</p>",
        )
        d = _base_dossier(
            "F-2026-9902", "NUMEROTATION", "subdivision_absente",
            [_src_entry(src), _src_entry(prev), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "du 3° de l'article L. 142-8"),
                _cit_entry(prev, "cible_anterieure", "3° C."),
                _cit_entry(curr, "cible_actuelle", "2° B."),
            ],
        )
        res = checks.check_subdivision_absente(d, {src.id: src, prev.id: prev, curr.id: curr})
        self.assertTrue(res["ok"], res["errors"])

    def test_subdivision_roman_absente_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000211", "R147-2", "VIGUEUR", "2023-12-31", "2999-01-01",
            "<p>Les dispositions du III et du IV de l'article R. 133-9-1 sont applicables.</p>",
        )
        prev = _make_article(
            "LEGIARTI000000000212", "R133-9-1", "MODIFIE", "2019-03-02", "2019-07-08",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p><p>IV.-D.</p>",
        )
        curr = _make_article(
            "LEGIARTI000000000213", "R133-9-1", "VIGUEUR", "2019-07-08", "2999-01-01",
            "<p>I.-A.</p><p>II.-B.</p><p>III.-C.</p>",
        )
        d = _base_dossier(
            "F-2026-9904", "NUMEROTATION", "subdivision_absente",
            [_src_entry(src), _src_entry(prev), _src_entry(curr)],
            [
                _cit_entry(src, "citant", "du IV de l'article R. 133-9-1"),
                _cit_entry(prev, "cible_anterieure", "IV.-D."),
                _cit_entry(curr, "cible_actuelle", "III.-C."),
            ],
        )
        res = checks.check_subdivision_absente(d, {src.id: src, prev.id: prev, curr.id: curr})
        self.assertTrue(res["ok"], res["errors"])
        self.assertEqual(res["details"]["subdivision_citee"], "IV")

    def test_alinea_deplace_synthetic(self) -> None:
        src = _make_article(
            "LEGIARTI000000000301", "D161-13-5", "VIGUEUR", "2016-07-01", "2999-01-01",
            "<p>En application du troisième alinéa de l'article L. 161-36-3.</p>",
        )
        v1 = _make_article(
            "LEGIARTI000000000302", "L161-36-3", "MODIFIE", "2016-01-28", "2026-06-27",
            "<p>Premier.</p><p>Deuxième.</p><p>Publication périodique.</p><p>Quatrième.</p>",
        )
        v2 = _make_article(
            "LEGIARTI000000000303", "L161-36-3", "VIGUEUR", "2026-06-27", "2999-01-01",
            "<p>Premier A.</p><p>Premier B.</p><p>Deuxième.</p><p>Publication périodique.</p><p>Quatrième.</p>",
        )
        d = _base_dossier(
            "F-2026-9903", "NUMEROTATION", "alinea_deplace",
            [_src_entry(src), _src_entry(v1, role="cible_chaine"), _src_entry(v2, role="cible_chaine")],
            [
                _cit_entry(src, "citant", "troisième alinéa de l'article L. 161-36-3"),
                _cit_entry(v1, "cible_origine", "Publication périodique."),
                _cit_entry(v2, "cible_actuelle", "Publication périodique."),
            ],
        )
        res = checks.check_alinea_deplace(d, {src.id: src, v1.id: v1, v2.id: v2})
        self.assertTrue(res["ok"], res["errors"])
        self.assertEqual(res["details"]["rang_final"], 4)


@unittest.skipUnless(
    dila_reader.DEFAULT_DILA_DIR.is_dir() and not os.environ.get("BDL_SKIP_DILA_LIVE"),
    "Cache DILA local absent ou BDL_SKIP_DILA_LIVE défini.",
)
class TestLiveDilaReplay(unittest.TestCase):
    def test_live_dila_matches_all_dossiers(self) -> None:
        paths = sorted(HERE.glob("F-*/dossier.yaml"))
        ok, results = verifier_tous.replay_dossiers(paths)
        msgs = [f"{r['id']}: {r['errors']}" for r in results if not r["ok"]]
        self.assertTrue(ok, "Échecs de rejeu DILA :\n" + "\n".join(msgs))


if __name__ == "__main__":
    unittest.main()
