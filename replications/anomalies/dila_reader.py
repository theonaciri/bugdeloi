#!/usr/bin/env python3
"""Lecteur indépendant et en flux des archives officielles DILA (LEGI).

Lit directement le stock global (`Freemium_legi_global_*.tar.gz`) et les
incréments (`LEGI_*.tar.gz`) via un parseur POSIX tar brut (lookup O(1) sur le
nom de fichier), sans dépendre de PostgreSQL ni du code de `packages/sweep`.
Aucun fichier d'archive n'est modifié ni extrait en masse sur disque.
"""

from __future__ import annotations

import hashlib
import html
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

DEFAULT_DILA_DIR = Path("/home/ubuntu/.cache/bugdeloi/dila")

GLOBAL_RE = re.compile(r"^Freemium_legi_global_(\d{8}-\d{6})\.tar\.gz$")
INCR_RE = re.compile(r"^LEGI_(\d{8}-\d{6})\.tar\.gz$")
TAG_RE = re.compile(r"<[^>]+>")
BR_P_RE = re.compile(r"<(?:/?(?:p|div|li|tr|h[1-6]|blockquote)\b[^>]*|br\s*/?)>", re.IGNORECASE)
WS_RE = re.compile(r"\s+")
SUP_LINE_RE = re.compile(r"^\s*(.+?)(?:\s+D)?\s*$")
SUP_NAMES = {b"liste_suppression_legi.dat", b"liste_suppression_legi_dossier.dat"}


@dataclass
class ArchiveEntry:
    path: Path
    kind: str  # "global" | "increment"
    stamp: str
    sha256: str = ""


@dataclass
class LegiVersionLink:
    id: str
    num: str
    etat: str
    debut: str
    fin: str
    origine: str


@dataclass
class LegiCitationLink:
    id: str
    cidtexte: str
    naturetexte: str
    num: str
    sens: str
    typelien: str
    label: str


@dataclass
class LegiArticle:
    id: str
    archive: str
    archive_sha256: str
    member_path: str
    xml_sha256: str
    text_id: str
    titre_txt: str
    num: str
    etat: str
    date_debut: str
    date_fin: str
    type_article: str
    content_html: str
    nota_html: str
    content_text: str
    content_text_sha256: str
    paragraphs: list[str]
    versions: list[LegiVersionLink] = field(default_factory=list)
    liens: list[LegiCitationLink] = field(default_factory=list)
    deleted_by: str | None = None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize_text(raw_html: str) -> str:
    """Normalisation texte brut indépendante : retire les balises, décode HTML, replie les espaces."""
    no_tags = TAG_RE.sub(" ", raw_html)
    unescaped = html.unescape(no_tags)
    unescaped = unescaped.replace("\u00a0", " ").replace("\u202f", " ")
    return WS_RE.sub(" ", unescaped).strip()


def split_paragraphs(raw_html: str) -> list[str]:
    """Découpe un bloc HTML LEGI en alinéas non vides (séparateurs <p>, <br>, <div>, <li>)."""
    if not raw_html:
        return []
    parts = BR_P_RE.split(raw_html)
    return [t for part in parts if (t := normalize_text(part))]


def normalize_num(num: str) -> str:
    s = num.strip().upper().replace("\u00a0", " ")
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"^([LRDA])\.\s*", r"\1", s)
    s = re.sub(r"^([LRDA])\s+", r"\1", s)
    return s


def canonical_member_path(member_name: str) -> str:
    idx = member_name.find("legi/")
    return member_name[idx:] if idx >= 0 else member_name.lstrip("./")


def list_archives(
    dila_dir: Path = DEFAULT_DILA_DIR,
    up_to_stamp: str | None = None,
) -> list[ArchiveEntry]:
    globals_: list[ArchiveEntry] = []
    incrs: list[ArchiveEntry] = []
    for name in sorted(os.listdir(dila_dir)):
        p = dila_dir / name
        if not p.is_file():
            continue
        m_g = GLOBAL_RE.match(name)
        if m_g:
            globals_.append(ArchiveEntry(path=p, kind="global", stamp=m_g.group(1)))
            continue
        m_i = INCR_RE.match(name)
        if m_i:
            incrs.append(ArchiveEntry(path=p, kind="increment", stamp=m_i.group(1)))
    if not globals_:
        raise FileNotFoundError(f"Aucune archive globale Freemium_legi_global_*.tar.gz dans {dila_dir}")
    globals_.sort(key=lambda e: e.stamp)
    selected_global = globals_[-1]
    selected_incrs = [
        e
        for e in sorted(incrs, key=lambda x: x.stamp)
        if e.stamp >= selected_global.stamp and (up_to_stamp is None or e.stamp <= up_to_stamp)
    ]
    return [selected_global, *selected_incrs]


def verify_sidecar_sha256(entry: ArchiveEntry) -> str:
    digest = sha256_file(entry.path)
    sidecar = Path(str(entry.path) + ".sha256")
    if sidecar.is_file():
        expected = sidecar.read_text(encoding="utf-8").strip().split()[0].lower()
        if expected and expected != digest:
            raise ValueError(
                f"Empreinte SHA-256 incohérente pour {entry.path.name}: "
                f"attendu {expected}, obtenu {digest}"
            )
    entry.sha256 = digest
    return digest


def _inner_xml(elem: ET.Element | None) -> str:
    if elem is None:
        return ""
    chunks: list[str] = []
    if elem.text:
        chunks.append(elem.text)
    for child in elem:
        chunks.append(ET.tostring(child, encoding="unicode", method="xml"))
    return "".join(chunks).strip()


def parse_article_xml(
    raw_bytes: bytes,
    archive_name: str,
    archive_sha256: str,
    member_path: str,
) -> LegiArticle:
    root = ET.fromstring(raw_bytes)
    art_id = (root.findtext("./META/META_COMMUN/ID") or "").strip()
    num = (root.findtext("./META/META_SPEC/META_ARTICLE/NUM") or "").strip()
    etat = (root.findtext("./META/META_SPEC/META_ARTICLE/ETAT") or "").strip()
    date_debut = (root.findtext("./META/META_SPEC/META_ARTICLE/DATE_DEBUT") or "").strip()
    date_fin = (root.findtext("./META/META_SPEC/META_ARTICLE/DATE_FIN") or "").strip()
    type_art = (root.findtext("./META/META_SPEC/META_ARTICLE/TYPE") or "").strip()

    texte_el = root.find("./CONTEXTE/TEXTE")
    text_id = ""
    titre_txt = ""
    if texte_el is not None:
        titre_el = texte_el.find("./TITRE_TXT")
        if titre_el is not None:
            text_id = (titre_el.attrib.get("id_txt") or "").strip()
            titre_txt = (titre_el.text or "").strip()
        if not text_id:
            text_id = (texte_el.attrib.get("cid") or "").strip()

    content_html = _inner_xml(root.find("./BLOC_TEXTUEL/CONTENU"))
    nota_html = _inner_xml(root.find("./NOTA/CONTENU"))
    content_text = normalize_text(content_html)
    paragraphs = split_paragraphs(content_html)

    versions = [
        LegiVersionLink(
            id=(el.attrib.get("id") or "").strip(),
            num=(el.attrib.get("num") or "").strip(),
            etat=(el.attrib.get("etat") or "").strip(),
            debut=(el.attrib.get("debut") or "").strip(),
            fin=(el.attrib.get("fin") or "").strip(),
            origine=(el.attrib.get("origine") or "").strip(),
        )
        for el in root.findall("./VERSIONS/VERSION/LIEN_ART")
    ]

    liens = [
        LegiCitationLink(
            id=(el.attrib.get("id") or "").strip(),
            cidtexte=(el.attrib.get("cidtexte") or "").strip(),
            naturetexte=(el.attrib.get("naturetexte") or "").strip(),
            num=(el.attrib.get("num") or "").strip(),
            sens=(el.attrib.get("sens") or "").strip(),
            typelien=(el.attrib.get("typelien") or "").strip(),
            label=(el.text or "").strip(),
        )
        for el in root.findall("./LIENS/LIEN")
    ]

    return LegiArticle(
        id=art_id,
        archive=archive_name,
        archive_sha256=archive_sha256,
        member_path=member_path,
        xml_sha256=hashlib.sha256(raw_bytes).hexdigest(),
        text_id=text_id,
        titre_txt=titre_txt,
        num=num,
        etat=etat,
        date_debut=date_debut,
        date_fin=date_fin,
        type_article=type_art,
        content_html=content_html,
        nota_html=nota_html,
        content_text=content_text,
        content_text_sha256=sha256_text(content_text),
        paragraphs=paragraphs,
        versions=versions,
        liens=liens,
    )


def _read_exact(stream, n: int) -> bytes:
    out = bytearray()
    while len(out) < n:
        chunk = stream.read(n - len(out))
        if not chunk:
            return bytes(out)
        out.extend(chunk)
    return bytes(out)


def _skip_exact(stream, n: int) -> None:
    rem = n
    while rem > 0:
        chunk = stream.read(min(rem, 65536))
        if not chunk:
            return
        rem -= len(chunk)


def _scan_tar_raw(
    archive_path: Path,
    wanted_names: set[bytes],
    read_suppressions: bool = True,
) -> tuple[dict[str, bytes], list[str], list[str]]:
    proc = subprocess.Popen(
        ["gzip", "-dc", str(archive_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=1024 * 1024,
    )
    assert proc.stdout is not None
    st = proc.stdout
    found: dict[str, bytes] = {}
    sup_files: list[str] = []
    sup_dirs: list[str] = []
    long_name: bytes | None = None
    pax_path: bytes | None = None
    try:
        while True:
            hdr = _read_exact(st, 512)
            if len(hdr) < 512 or hdr == b"\x00" * 512:
                break
            typeflag = hdr[156:157]
            size_field = hdr[124:136].rstrip(b"\x00 ")
            if not size_field:
                size = 0
            elif size_field[0] & 0x80:
                size = int.from_bytes(size_field, "big") & ((1 << (8 * len(size_field) - 1)) - 1)
            else:
                size = int(size_field, 8)
            pad = (-size) & 511

            if typeflag == b"L":
                long_name = _read_exact(st, size).rstrip(b"\x00")
                _skip_exact(st, pad)
                continue
            if typeflag == b"x":
                data = _read_exact(st, size)
                _skip_exact(st, pad)
                for line in data.splitlines():
                    sp = line.find(b" path=")
                    if sp != -1:
                        pax_path = line[sp + 6 :]
                continue
            if typeflag == b"g":
                _skip_exact(st, size + pad)
                continue

            if pax_path is not None:
                name = pax_path
            elif long_name is not None:
                name = long_name
            else:
                raw_name = hdr[0:100].split(b"\x00", 1)[0]
                prefix = hdr[345:500].split(b"\x00", 1)[0]
                name = (prefix + b"/" + raw_name) if prefix else raw_name
            pax_path = None
            long_name = None

            if typeflag in (b"0", b"\x00", b""):
                slash = name.rfind(b"/")
                base = name[slash + 1 :] if slash >= 0 else name
                if base in wanted_names or (read_suppressions and base in SUP_NAMES):
                    data = _read_exact(st, size)
                    _skip_exact(st, pad)
                    if base in wanted_names:
                        found[name.decode("utf-8", errors="replace")] = data
                    else:
                        is_dir = base == b"liste_suppression_legi_dossier.dat"
                        for line in data.decode("utf-8", errors="ignore").splitlines():
                            m = SUP_LINE_RE.match(line)
                            if not m or not m.group(1):
                                continue
                            norm_p = canonical_member_path(m.group(1))
                            if is_dir:
                                sup_dirs.append(norm_p.rstrip("/") + "/")
                            else:
                                sup_files.append(norm_p)
                    continue
            _skip_exact(st, size + pad)

        # Drainer le bourrage final pour éviter SIGPIPE sur gzip et valider l'intégrité du flux.
        while st.read(65536):
            pass
    finally:
        st.close()
        stderr = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(f"gzip -dc a échoué sur {archive_path.name} (code {rc}): {stderr}")
    return found, sup_files, sup_dirs


def load_articles_from_dila(
    wanted_ids: set[str],
    dila_dir: Path = DEFAULT_DILA_DIR,
    up_to_stamp: str | None = None,
    compute_archive_sha256: bool = True,
) -> tuple[dict[str, LegiArticle], list[ArchiveEntry]]:
    """Lit les archives DILA en ordre chronologique et retourne les articles demandés."""
    archives = list_archives(dila_dir=dila_dir, up_to_stamp=up_to_stamp)
    wanted_names = {f"{lid}.xml".encode("ascii") for lid in wanted_ids}
    articles: dict[str, LegiArticle] = {}
    used_archives: list[ArchiveEntry] = []

    for entry in archives:
        found, sup_files, sup_dirs = _scan_tar_raw(
            entry.path,
            wanted_names,
            read_suppressions=(entry.kind == "increment"),
        )
        if found:
            if compute_archive_sha256:
                verify_sidecar_sha256(entry)
            used_archives.append(entry)
            for member_name, raw in found.items():
                canon = canonical_member_path(member_name)
                art = parse_article_xml(raw, entry.path.name, entry.sha256, canon)
                articles[art.id] = art
        if sup_files or sup_dirs:
            sup_set = set(sup_files)
            for art in articles.values():
                if art.archive == entry.path.name:
                    continue
                if art.member_path in sup_set or any(art.member_path.startswith(d) for d in sup_dirs):
                    art.deleted_by = entry.path.name
    return articles, used_archives
