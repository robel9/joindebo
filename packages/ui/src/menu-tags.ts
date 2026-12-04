/**
 * Menu tags (DECISIONS 2026-11-23): a fixed list, each with its own colour, shown as a solid chip
 * next to a menu item. Same ids and order as the API's MENU_TAGS and the check on tc.menu_item.tags.
 * Colours come from the card palette (OwnLook); each text colour reads at 4.5:1 or better.
 */
export const MENU_TAG_IDS = ['hot', 'discount', 'new', 'popular', 'special', 'fasting'] as const;
export type MenuTag = (typeof MENU_TAG_IDS)[number];

export const MENU_TAG_COLORS: Record<MenuTag, { bg: string; fg: string }> = {
  hot: { bg: '#C8341F', fg: '#FFFFFF' },
  discount: { bg: '#0F6E4B', fg: '#FFFFFF' },
  new: { bg: '#1F5FA8', fg: '#FFFFFF' },
  popular: { bg: '#FFC72C', fg: '#222222' },
  special: { bg: '#6B3FA0', fg: '#FFFFFF' },
  fasting: { bg: '#0E7C86', fg: '#FFFFFF' },
};

/** Translation key for a tag's name, in packages/i18n. */
export const menuTagKey = (tag: MenuTag) => `menu.tag_${tag}` as const;

/** "1,250.50" style Birr amount without the currency word; whole Birr show no decimals. */
export function formatBirr(price: number): string {
  return price.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(price) ? 0 : 2, maximumFractionDigits: 2 });
}
