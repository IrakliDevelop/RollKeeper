import type {
  CopyableMonster,
  CopyModification,
  CopyModifications,
  CopyReference,
  CopyTemplate,
} from './bestiaryCopy.types';
import { applyCopyModification } from './bestiaryCopyModifiers';

// Source metadata belongs to the variant unless the copy explicitly preserves it.
const PRESERVE_ONLY = new Set([
  'page',
  'otherSources',
  'referenceSources',
  'srd',
  'srd52',
  'basicRules',
  'basicRules2024',
  'reprintedAs',
  'hasFluff',
  'hasFluffImages',
  'hasToken',
  'tokenCredit',
  'tokenCustom',
  'foundryTokenScale',
  'altArt',
  '_versions',
  'legendaryGroup',
  'environment',
  'soundClip',
  'variant',
  'dragonCastingColor',
  'familiar',
]);

function copyKey({ name, source }: CopyReference): string {
  return `${name.trim().toLowerCase()}|${source.trim().toLowerCase()}`;
}

export function createBestiaryCopyResolver(
  monsters: CopyableMonster[],
  templates: CopyTemplate[]
): (monster: CopyableMonster) => CopyableMonster {
  const byKey = new Map(monsters.map(monster => [copyKey(monster), monster]));
  const templatesByKey = new Map(
    templates.map(template => [copyKey(template), template])
  );
  const resolved = new Map<CopyableMonster, CopyableMonster>();
  const resolving = new Set<CopyableMonster>();

  function resolve(monster: CopyableMonster): CopyableMonster {
    const copy = monster._copy;
    if (!copy) return monster;
    const cached = resolved.get(monster);
    if (cached) return cached;
    if (resolving.has(monster))
      throw new Error(`Circular bestiary copy: ${monster.name}`);

    const base = byKey.get(copyKey(copy));
    if (!base)
      throw new Error(`Missing bestiary copy source: ${copyKey(copy)}`);
    const appliedTemplates = (copy._templates ?? []).map(reference => {
      const template = templatesByKey.get(copyKey(reference));
      if (!template)
        throw new Error(
          `Missing bestiary copy template: ${copyKey(reference)}`
        );
      return template;
    });

    resolving.add(monster);
    try {
      const result = mergeCopy(resolve(base), monster, copy, appliedTemplates);
      resolved.set(monster, result);
      return result;
    } finally {
      resolving.delete(monster);
    }
  }

  return resolve;
}

function mergeCopy(
  base: CopyableMonster,
  monster: CopyableMonster,
  copy: NonNullable<CopyableMonster['_copy']>,
  templates: CopyTemplate[]
): CopyableMonster {
  const result = structuredClone(monster);
  delete result._copy;
  const preserve = copy._preserve;
  for (const [key, value] of Object.entries(base)) {
    const mayInherit =
      !PRESERVE_ONLY.has(key) || preserve?.[key] || preserve?.['*'];
    if (!Object.hasOwn(monster, key) && mayInherit) {
      result[key] = structuredClone(value);
    }
  }

  const mods = new Map<string, CopyModification[]>();
  appendMods(mods, copy._mod);
  for (const { apply } of templates) {
    for (const [key, value] of Object.entries(apply._root ?? {})) {
      if (!Object.hasOwn(monster, key)) result[key] = structuredClone(value);
    }
    appendMods(mods, apply._mod);
  }

  // Property edits run before whole-block edits and prose replacements.
  const last = ['_', '*'];
  const orderedMods = [...mods].sort(
    ([a], [b]) => last.indexOf(a) - last.indexOf(b)
  );
  for (const [property, edits] of orderedMods) {
    for (const edit of edits) {
      applyCopyModification(result, property, edit);
    }
  }
  return result;
}

function appendMods(
  target: Map<string, CopyModification[]>,
  mods: CopyModifications | undefined
) {
  for (const [key, value] of Object.entries(mods ?? {})) {
    const edits = Array.isArray(value) ? value : [value];
    target.set(key, [...(target.get(key) ?? []), ...edits]);
  }
}
