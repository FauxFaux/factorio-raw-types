export const ICONS_KINDS = [
  'entity',
  'fluid',
  'item',
  'recipe',
  'tech',
] as const;

export type IconsCoord = [number, number];
export type IconsKind = (typeof ICONS_KINDS)[number];
export type IconsKey = `${IconsKind}:${string}`;
export type Icons = Record<IconsKey, IconsCoord>;
