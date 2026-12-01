import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCardCatalog, RULESET_PRESETS } from '../src/engine/index.js';
import {
  CLASSIC_TO_NEXUS92_SKIN,
  getVisualCardArt,
  NEXUS_92_BY_ID,
  NEXUS_92_CARDS
} from '../src/app/generated/nexus92Manifest.js';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

describe('Sun & Moon 92-card art manifest and WebP assets', () => {
  it('catalogs all 92 Sun & Moon Nexus cards with balanced realms and arcana', () => {
    expect(NEXUS_92_CARDS).toHaveLength(92);

    const majors = NEXUS_92_CARDS.filter((c) => c.arcana === 'Major');
    const minors = NEXUS_92_CARDS.filter((c) => c.arcana === 'Minor');
    const sunlight = NEXUS_92_CARDS.filter((c) => c.deck === 'sunlight');
    const moonlight = NEXUS_92_CARDS.filter((c) => c.deck === 'moonlight');

    expect(majors).toHaveLength(20);
    expect(minors).toHaveLength(72);
    expect(sunlight).toHaveLength(46);
    expect(moonlight).toHaveLength(46);

    // Every Sun & Moon Major (20/20) must have compiled artwork.
    expect(majors.every((m) => m.hasArtwork)).toBe(true);
  });

  it('has real WebP sm and lg assets on disk for every illustrated card', () => {
    const illustrated = NEXUS_92_CARDS.filter((c) => c.hasArtwork);
    expect(illustrated.length).toBeGreaterThanOrEqual(66);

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

  it('maps every 48-card Classic MVP card cleanly, including all 12 Courts to illustrated Majors', () => {
    const deck = Object.values(buildCardCatalog(RULESET_PRESETS['poker-proto-e']!));
    expect(deck).toHaveLength(48);

    for (const card of deck) {
      expect(CLASSIC_TO_NEXUS92_SKIN[card.id]).toBeTruthy();
      const art = getVisualCardArt(card.id);
      expect(art).not.toBeNull();
      expect(NEXUS_92_BY_ID[art!.id]).toBeDefined();

      if (card.family === 'classic-court') {
        expect(art!.arcana).toBe('Major');
        expect(art!.hasArtwork).toBe(true);
      }
    }
  });
});
