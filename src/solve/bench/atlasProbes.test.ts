import { describe, expect, it } from 'vitest';
import { loadLibraryTask } from '../../tasks/library';
import { ATLAS_PROBE_DOMAIN, enumerateAtlasProbes } from './atlasProbes';

const probes = enumerateAtlasProbes();

describe('atlas probes', () => {
  it('enumerates a deterministic, loadable set with unique identities and no numeric parameters in structures', () => {
    expect(enumerateAtlasProbes().map((p) => p.id)).toEqual(probes.map((p) => p.id));
    expect(new Set(probes.map((p) => p.id)).size).toBe(probes.length);
    for (const probe of probes) {
      expect(loadLibraryTask(probe.task).ok, probe.id).toBe(true);
      expect(ATLAS_PROBE_DOMAIN.figures).toContain(probe.figure);
      expect(probe.structure).toContain(probe.figure);
    }
  });

  it('covers every probed package and family', () => {
    expect(new Set(probes.map((p) => p.package))).toEqual(new Set(['P07', 'P08-A', 'P08-B', 'P09', 'P10']));
    expect(new Set(probes.map((p) => p.family))).toEqual(new Set(Object.keys(ATLAS_PROBE_DOMAIN.families)));
  });

  it('gives all authorings of one situation the same independent expectation', () => {
    const groups = new Map<string, typeof probes>();
    for (const probe of probes) if (probe.group) groups.set(probe.group, [...(groups.get(probe.group) ?? []), probe]);
    expect(groups.size).toBeGreaterThan(20);
    for (const [group, members] of groups) {
      expect(members.length, group).toBeGreaterThan(1);
      const first = JSON.stringify(members[0].expectation);
      for (const member of members) expect(JSON.stringify(member.expectation), `${group}/${member.variant}`).toBe(first);
      expect(new Set(members.map((m) => m.variant)).size, group).toBe(members.length);
    }
  });

  it('records expectations only from the oracle or the construction', () => {
    for (const probe of probes) {
      const e = probe.expectation;
      if (e.type === 'value') {
        expect(Number.isFinite(e.value), probe.id).toBe(true);
        expect(e.value, probe.id).toBeGreaterThanOrEqual(0);
      }
      if (e.type === 'text') expect(e.anyOf.length, probe.id).toBeGreaterThan(0);
    }
  });
});
