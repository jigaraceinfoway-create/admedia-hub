/** Media types the workflow engine supports. Phase 1 ships Print only (BRD §14). */
export const MEDIA_TYPES = ['PRINT', 'DIGITAL', 'TV', 'RADIO'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

/** Print colour options. The multiplier itself is master data, never hard-coded (I-10). */
export const PRINT_COLOURS = ['BW', 'TWO_COLOUR', 'FOUR_COLOUR'] as const;
export type PrintColour = (typeof PRINT_COLOURS)[number];

/** SRS FR-PRT-03 ad-type list. */
export const AD_TYPES = [
  'CLASSIFIED_TEXT',
  'CLASSIFIED_DISPLAY',
  'DISPLAY',
  'RECRUITMENT',
  'PROPERTY',
  'MATRIMONIAL',
  'OBITUARY',
  'TENDER',
  'EDUCATION',
  'GOVERNMENT',
] as const;
export type AdType = (typeof AD_TYPES)[number];
