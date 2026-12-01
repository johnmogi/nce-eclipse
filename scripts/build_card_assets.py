#!/usr/bin/env python3
"""
Deterministic WebP Card Art Compiler & 92-Card Manifest Generator for Nexus Eclipse.

Reads:
  - C:/P6/NEXUS_92_MASTER.json
  - C:/P6/finals/majors/MASTER_DECK/*.png (20/20 Sun & Moon Majors)
  - C:/P6/finals/minors/CHAMPIONS/<lineage>/*.png (Champion Minors)

Writes:
  - public/cards/sm/<id>.webp (360px wide WebP for tabletop cards & gallery)
  - public/cards/lg/<id>.webp (720px wide WebP for hover/click zoom lightbox)
  - src/app/generated/nexus92Manifest.ts (typed 92-card catalog + 48-card Classic skin map)
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from PIL import Image

ROOT = Path("C:/P6/nexus-eclipse-engine")
MASTER_JSON = Path("C:/P6/NEXUS_92_MASTER.json")
MAJORS_DIR = Path("C:/P6/finals/majors/MASTER_DECK")
MINORS_CHAMPIONS_DIR = Path("C:/P6/finals/minors/CHAMPIONS")

OUT_SM = ROOT / "public" / "cards" / "sm"
OUT_LG = ROOT / "public" / "cards" / "lg"
OUT_MANIFEST = ROOT / "src" / "app" / "generated" / "nexus92Manifest.ts"

OUT_SM.mkdir(parents=True, exist_ok=True)
OUT_LG.mkdir(parents=True, exist_ok=True)
OUT_MANIFEST.parent.mkdir(parents=True, exist_ok=True)

# Map NEXUS_92_MASTER lineage names -> CHAMPIONS subdirectory
LINEAGE_FOLDER = {
    "roses": "roses",
    "vines": "vines",
    "vessels": "vessels",
    "crystals": "crystals",
    "air": "air",
    "fire": "fire",
    "water": "water",
    "earth": "earth",
}


def find_major_source(deck: str, rank: int) -> Path | None:
    prefix = f"{rank:02d}-{deck}-"
    if not MAJORS_DIR.exists():
        return None
    for p in sorted(MAJORS_DIR.glob("*.png")):
        if p.name.lower().startswith(prefix):
            return p
    return None


def find_minor_source(lineage: str, rank: int) -> Path | None:
    folder = LINEAGE_FOLDER.get(lineage.lower())
    if not folder:
        return None
    d = MINORS_CHAMPIONS_DIR / folder
    if not d.exists():
        return None
    rank_pat = re.compile(rf"^{re.escape(folder)}_{rank:02d}_.*\.png$", re.IGNORECASE)
    for p in sorted(d.glob("*.png")):
        if rank_pat.match(p.name):
            return p
    return None


def convert_to_webp(src: Path, dst_sm: Path, dst_lg: Path) -> tuple[int, int]:
    if dst_sm.exists() and dst_lg.exists():
        return dst_sm.stat().st_size, dst_lg.stat().st_size
    with Image.open(src) as img:
        rgb = img.convert("RGB")
        w, h = rgb.size

        # Table card tier: max width 360px
        sm_w = min(360, w)
        sm_h = max(1, round(h * (sm_w / w)))
        sm_img = rgb.resize((sm_w, sm_h), Image.Resampling.LANCZOS)
        sm_img.save(dst_sm, "WEBP", quality=82, method=6)

        # Lightbox zoom tier: max width 720px
        lg_w = min(720, w)
        lg_h = max(1, round(h * (lg_w / w)))
        lg_img = rgb.resize((lg_w, lg_h), Image.Resampling.LANCZOS)
        lg_img.save(dst_lg, "WEBP", quality=86, method=6)

        return dst_sm.stat().st_size, dst_lg.stat().st_size


def main() -> None:
    raw = json.loads(MASTER_JSON.read_text(encoding="utf-8"))
    cards = raw["cards"]
    entries = []

    total_sm_bytes = 0
    total_lg_bytes = 0
    art_ready_count = 0

    for c in cards:
        cid = c["id"]
        deck = str(c["deck"]).lower()  # sunlight | moonlight
        arcana = c["arcana"]  # Major | Minor
        rank = int(c["rank"])
        lineage = str(c["lineage"]).lower()
        raw_el = str(c["element"]).lower()
        element = None
        for candidate in ("air", "fire", "water", "earth"):
            if candidate in raw_el:
                element = candidate
                break

        src = find_major_source(deck, rank) if arcana == "Major" else find_minor_source(lineage, rank)
        has_art = src is not None
        sm_url = None
        lg_url = None
        source_file = None

        if src is not None:
            slug = cid.lower()
            dst_sm = OUT_SM / f"{slug}.webp"
            dst_lg = OUT_LG / f"{slug}.webp"
            sm_b, lg_b = convert_to_webp(src, dst_sm, dst_lg)
            total_sm_bytes += sm_b
            total_lg_bytes += lg_b
            art_ready_count += 1
            sm_url = f"/cards/sm/{slug}.webp"
            lg_url = f"/cards/lg/{slug}.webp"
            source_file = src.name

        entries.append(
            {
                "id": cid,
                "deck": deck,
                "arcana": arcana,
                "element": element,
                "lineage": lineage,
                "rank": rank,
                "printedTitle": c["printed_title"],
                "pairedCard": c["paired_card"],
                "lifecycle": c["lifecycle"],
                "coreMeaning": c["core_meaning"],
                "hasArtwork": has_art,
                "smUrl": sm_url,
                "lgUrl": lg_url,
                "sourceFile": source_file,
            }
        )

    # Curated 48-Card Classic -> Nexus 92 Visual Skin Mapping
    # - 12 Classic Courts map to 6 exact Sun-Moon Eclipse Pairs so opposite-color same-rank
    #   Classic Eclipses visually collide as authentic Sunlight + Moonlight pairs!
    # - 36 Classic Minors map to real Champion artwork (preferring Moonlight for Black Air/Fire,
    #   Sunlight for Red Water/Earth, falling back across realms when a rank's art is ready!)
    entry_by_id = {e["id"]: e for e in entries}

    def pick_minor_art(element: str, rank: int, preferred_decks: list[str]) -> str:
        candidates = [
            e
            for deck_pref in preferred_decks
            for e in entries
            if e["arcana"] == "Minor" and e["deck"] == deck_pref and e["element"] == element and e["rank"] == rank
        ]
        for cand in candidates:
            if cand["hasArtwork"]:
                return cand["id"]
        return candidates[0]["id"]

    classic_map: dict[str, str] = {}
    for r in range(1, 10):
        rr = f"{r:02d}"
        classic_map[f"classic-air-{rr}"] = pick_minor_art("air", r, ["moonlight", "sunlight"])
        classic_map[f"classic-fire-{rr}"] = pick_minor_art("fire", r, ["moonlight", "sunlight"])
        classic_map[f"classic-water-{rr}"] = pick_minor_art("water", r, ["sunlight", "moonlight"])
        classic_map[f"classic-earth-{rr}"] = pick_minor_art("earth", r, ["sunlight", "moonlight"])

    # 12 Classic Courts -> 6 iconic Sun/Moon Major Pairs:
    # Prince (J): Black = Moon (Daydreamer / Falling Star) vs Red = Sun (Wise / Rising Star)
    classic_map["classic-air-prince"] = "MOON-MAJ-01"
    classic_map["classic-fire-prince"] = "MOON-MAJ-06"
    classic_map["classic-water-prince"] = "SUN-MAJ-01"
    classic_map["classic-earth-prince"] = "SUN-MAJ-06"
    # Queen (Q): Black = Moon (Reflection / Sheman) vs Red = Sun (Connection / Lucid Dreamer)
    classic_map["classic-air-queen"] = "MOON-MAJ-02"
    classic_map["classic-fire-queen"] = "MOON-MAJ-03"
    classic_map["classic-water-queen"] = "SUN-MAJ-02"
    classic_map["classic-earth-queen"] = "SUN-MAJ-03"
    # King (K): Black = Moon (The Moon / Shekhinah) vs Red = Sun (The Sun / Dual Harmony)
    classic_map["classic-air-king"] = "MOON-MAJ-00"
    classic_map["classic-fire-king"] = "MOON-MAJ-09"
    classic_map["classic-water-king"] = "SUN-MAJ-00"
    classic_map["classic-earth-king"] = "SUN-MAJ-09"

    classic_art_ready = sum(1 for target_id in classic_map.values() if entry_by_id[target_id]["hasArtwork"])

    ts_content = (
        "// AUTO-GENERATED by scripts/build_card_assets.py — do not hand-edit.\n"
        "import type { Element } from '../../engine/index.js';\n\n"
        "export interface Nexus92CardMeta {\n"
        "  readonly id: string;\n"
        "  readonly deck: 'sunlight' | 'moonlight';\n"
        "  readonly arcana: 'Major' | 'Minor';\n"
        "  readonly element: Element | null;\n"
        "  readonly lineage: string;\n"
        "  readonly rank: number;\n"
        "  readonly printedTitle: string;\n"
        "  readonly pairedCard: string;\n"
        "  readonly lifecycle: string;\n"
        "  readonly coreMeaning: string;\n"
        "  readonly hasArtwork: boolean;\n"
        "  readonly smUrl: string | null;\n"
        "  readonly lgUrl: string | null;\n"
        "  readonly sourceFile: string | null;\n"
        "}\n\n"
        f"export const NEXUS_92_CARDS: readonly Nexus92CardMeta[] = {json.dumps(entries, indent=2, ensure_ascii=False)} as const;\n\n"
        "export const NEXUS_92_BY_ID: Readonly<Record<string, Nexus92CardMeta>> = Object.fromEntries(\n"
        "  NEXUS_92_CARDS.map((c) => [c.id, c])\n"
        ");\n\n"
        f"export const CLASSIC_TO_NEXUS92_SKIN: Readonly<Record<string, string>> = {json.dumps(classic_map, indent=2)} as const;\n\n"
        "export function getVisualCardArt(cardId: string): Nexus92CardMeta | null {\n"
        "  if (NEXUS_92_BY_ID[cardId]) return NEXUS_92_BY_ID[cardId]!;\n"
        "  const mappedId = CLASSIC_TO_NEXUS92_SKIN[cardId];\n"
        "  return mappedId ? NEXUS_92_BY_ID[mappedId] ?? null : null;\n"
        "}\n"
    )

    OUT_MANIFEST.write_text(ts_content, encoding="utf-8")
    print(
        f"Compiled {art_ready_count}/92 Sun & Moon cards to WebP "
        f"(sm: {total_sm_bytes / 1024:.1f} KB, lg: {total_lg_bytes / 1024:.1f} KB). "
        f"48-Card Classic skin art coverage: {classic_art_ready}/48 cards."
    )


if __name__ == "__main__":
    main()
