import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCardCatalog, RULESET_PRESETS } from '../src/engine/index.js';
import {
  CARD_BACK_URLS,
  CLASSIC_TO_NEXUS92_SKIN,
  getVisualCardArt,
  NEXUS_92_BY_ID,
  NEXUS_92_CARDS
} from '../src/app/generated/nexus92Manifest.js';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

describe('Low-Poly Sun & Moon 92-card art manifest, painted card backs & WebP assets', () => {
  it('catalogs all 92 Sun & Moon cards with 20/20 Majors and 36/36 Sunlight Minors illustrated', () => {
    expect(NEXUS_92_CARDS).toHaveLength(92);

    const majors = NEXUS_92_CARDS.filter((c) => c.arcana === 'Major');
    const minors = NEXUS_92_CARDS.filter((c) => c.arcana === 'Minor');
    const sunlight = NEXUS_92_CARDS.filter((c) => c.deck === 'sunlight');
    const moonlight = NEXUS_92_CARDS.filter((c) => c.deck === 'moonlight');

    expect(majors).toHaveLength(20);
    expect(minors).toHaveLength(72);
    expect(sunlight).toHaveLength(46);
    expect(moonlight).toHaveLength(46);

    // Every single card in the 92-card Sun & Moon Master Deck (20/20 Majors + 72/72 Minors) has low-poly art!
    expect(majors.every((m) => m.hasArtwork)).toBe(true);
    expect(sunlight.every((s) => s.hasArtwork)).toBe(true);
    expect(moonlight.every((m) => m.hasArtwork)).toBe(true);
  });

  it('has real WebP painted card backs and sm/lg card assets on disk', () => {
    for (const [group, url] of Object.entries(CARD_BACK_URLS)) {
      expect(url, `Back URL for ${group}`).toMatch(/^\/cards\/backs\/.+\.webp$/);
      const diskPath = path.join(PUBLIC_DIR, url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing back WebP: ${diskPath}`).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(5_000);
    }

    const illustrated = NEXUS_92_CARDS.filter((c) => c.hasArtwork);
    expect(illustrated).toHaveLength(92);

    for (const card of illustrated) {
      expect(card.smUrl).toMatch(/^\/cards\/sm\/.+\.webp$/);
      expect(card.lgUrl).toMatch(/^\/cards\/lg\/.+\.webp$/);
      const smDisk = path.join(PUBLIC_DIR, card.smUrl!.replace(/^\//, ''));
      const lgDisk = path.join(PUBLIC_DIR, card.lgUrl!.replace(/^\//, ''));
      expect(fs.existsSync(smDisk), `Missing sm asset: ${smDisk}`).toBe(true);
      expect(fs.existsSync(lgDisk), `Missing lg asset: ${lgDisk}`).toBe(true);
      expect(fs.statSync(smDisk).size).toBeGreaterThan(2_000);
      expect(fs.statSync(lgDisk).size).toBeGreaterThan(5_000);
    }
  });

  it('maps every 48-card Classic MVP card to illustrated low-poly art (48/48) and every 92-card ID directly', () => {
    const classicDeck = Object.values(buildCardCatalog(RULESET_PRESETS['poker-proto-e']!));
    expect(classicDeck).toHaveLength(48);

    for (const card of classicDeck) {
      expect(CLASSIC_TO_NEXUS92_SKIN[card.id]).toBeTruthy();
      const art = getVisualCardArt(card.id);
      expect(art).not.toBeNull();
      expect(art!.hasArtwork).toBe(true);
      expect(NEXUS_92_BY_ID[art!.id]).toBeDefined();
    }

    const nexus92Deck = Object.values(buildCardCatalog(RULESET_PRESETS['nexus-92-sun-moon']!));
    expect(nexus92Deck).toHaveLength(92);
    for (const card of nexus92Deck) {
      expect(getVisualCardArt(card.id)?.id).toBe(card.id);
    }
  });
});
