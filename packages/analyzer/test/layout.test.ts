import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { emptyLayout, measureDrift, nextLayout, occupancy } from '../src/layout.ts';

const path = fc.tuple(fc.constantFrom('src', 'src/a', 'src/a/b', 'src/c', 'lib'), fc.integer({ min: 0, max: 60 })).map(([folder, n]) => `${folder}/f${n}.ts`);
const tree = fc.uniqueArray(path, { minLength: 1, maxLength: 120 });

describe('layout', () => {
  it('gives every file its own lot inside its district', () => {
    fc.assert(
      fc.property(fc.array(tree, { minLength: 1, maxLength: 6 }), (commits) => {
        let layout = emptyLayout();
        for (const files of commits) {
          layout = nextLayout(layout, files);
          expect(layout.lots.size).toBe(files.length);
          expect(new Set([...layout.lots.values()].map((lot) => `${lot.x},${lot.y}`)).size).toBe(files.length);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('never moves a file that stays', () => {
    fc.assert(
      fc.property(tree, tree, (first, second) => {
        const before = nextLayout(emptyLayout(), first);
        expect(measureDrift(before.lots, nextLayout(before, second).lots).moved).toBe(0);
      }),
      { numRuns: 80 },
    );
  });

  it('keeps a renamed file in place and moves a file that changes folder', () => {
    const before = nextLayout(emptyLayout(), ['src/a.ts', 'src/b.ts', 'lib/c.ts']);
    const renamed = nextLayout(before, ['src/z.ts', 'src/b.ts', 'lib/c.ts'], new Map([['src/z.ts', 'src/a.ts']]));
    expect(renamed.lots.get('src/z.ts')).toEqual(before.lots.get('src/a.ts'));
    const moved = nextLayout(before, ['lib/a.ts', 'src/b.ts', 'lib/c.ts'], new Map([['lib/a.ts', 'src/a.ts']]));
    expect(measureDrift(before.lots, moved.lots, new Map([['lib/a.ts', 'src/a.ts']]))).toMatchObject({ kept: 3, moved: 1 });
  });

  it('does not depend on the order files are listed in', () => {
    const files = Array.from({ length: 50 }, (_, i) => `src/${i % 5}/f${i}.ts`);
    expect([...nextLayout(emptyLayout(), files).lots].sort()).toEqual([...nextLayout(emptyLayout(), [...files].reverse()).lots].sort());
  });

  it('gives land back when a district empties', () => {
    const full = nextLayout(emptyLayout(), Array.from({ length: 40 }, (_, i) => `src/f${i}.ts`));
    const small = nextLayout(full, ['src/f0.ts']);
    expect(small.blocks.size).toBe(1);
    expect(occupancy(full)).toBeGreaterThan(0.8);
  });
});
