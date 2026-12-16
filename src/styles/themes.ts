import type { BoardThemeId, PieceSetId, ThemeId } from '../chess/types';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  tagline: string;
  bg: string;
  accent: string;
  sqLight: string;
  sqDark: string;
  themeColor: string;
}

export interface BoardThemeMeta {
  id: BoardThemeId;
  name: string;
  sqLight: string;
  sqDark: string;
  coordLight: string;
  coordDark: string;
}

export const DEFAULT_THEME: ThemeId = 'daglicht';

export function isLightTheme(id: ThemeId): boolean {
  return id === 'daglicht' || id === 'papier';
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'daglicht',
    name: 'Daglicht',
    tagline: 'Fris wit en eucalyptus',
    bg: '#F3F6F5',
    accent: '#126652',
    sqLight: '#E5EFE7',
    sqDark: '#608875',
    themeColor: '#F3F6F5',
  },
  {
    id: 'nocturne',
    name: 'Donker',
    tagline: 'Antraciet en warm koper',
    bg: '#191918',
    accent: '#e2b67f',
    sqLight: '#EEEED2',
    sqDark: '#769656',
    themeColor: '#191918',
  },
  {
    id: 'brutalist',
    name: 'Zwart',
    tagline: 'Diep zwart met hoog contrast',
    bg: '#161617',
    accent: '#D9822B',
    sqLight: '#D9DADC',
    sqDark: '#575B61',
    themeColor: '#161617',
  },
  {
    id: 'vilt',
    name: 'Bosgroen',
    tagline: 'Klassiek donkergroen clubbord',
    bg: '#1A241E',
    accent: '#C79A4B',
    sqLight: '#E4DCC8',
    sqDark: '#5C7A54',
    themeColor: '#1A241E',
  },
  {
    id: 'papier',
    name: 'Papier',
    tagline: 'Warm ivoor en olijfgroen',
    bg: '#EFEEEA',
    accent: '#476B29',
    sqLight: '#EEEED2',
    sqDark: '#769656',
    themeColor: '#EFEEEA',
  },
  {
    id: 'staal',
    name: 'Leiblauw',
    tagline: 'Koel donkerblauw en ijs',
    bg: '#1F2630',
    accent: '#4589CC',
    sqLight: '#DEE5EC',
    sqDark: '#546E86',
    themeColor: '#1F2630',
  },
];

export interface PieceSetMeta {
  id: PieceSetId;
  name: string;
  tagline: string;
}

export const PIECE_SETS: PieceSetMeta[] = [
  { id: 'cburnett', name: 'Klassiek', tagline: 'Vertrouwde Staunton' },
  { id: 'merida', name: 'Merida', tagline: 'Traditioneel toernooi' },
];

export const BOARD_THEMES: BoardThemeMeta[] = [
  { id: 'green', name: 'Green', sqLight: '#EEEED2', sqDark: '#769656', coordLight: '#769656', coordDark: '#EEEED2' },
  { id: 'brown', name: 'Brown', sqLight: '#F0D9B5', sqDark: '#B58863', coordLight: '#946B49', coordDark: '#F0D9B5' },
  { id: 'walnut', name: 'Walnut', sqLight: '#D2B48C', sqDark: '#6E4B32', coordLight: '#5D3E28', coordDark: '#EAD8BE' },
  { id: 'wood', name: 'Tournament', sqLight: '#E8D0AA', sqDark: '#8C5A32', coordLight: '#784A26', coordDark: '#F2E2C6' },
  { id: 'icy-sea', name: 'Icy Sea', sqLight: '#DEE3E6', sqDark: '#718A99', coordLight: '#587180', coordDark: '#EDF1F3' },
  { id: 'blue', name: 'Blue', sqLight: '#E6EEF5', sqDark: '#4D7399', coordLight: '#3E6082', coordDark: '#EDF3F8' },
  { id: 'sky', name: 'Sky', sqLight: '#EFEFEF', sqDark: '#6CA0C8', coordLight: '#4F82AA', coordDark: '#F5F7FA' },
  { id: 'emerald', name: 'Emerald', sqLight: '#E6EFE6', sqDark: '#3A7D5C', coordLight: '#2E6A4C', coordDark: '#EDF5ED' },
  { id: 'purple', name: 'Purple', sqLight: '#EAE4F2', sqDark: '#7B61A6', coordLight: '#634A8D', coordDark: '#F2EEF8' },
  { id: 'bubblegum', name: 'Bubblegum', sqLight: '#FCE8EE', sqDark: '#DF7498', coordLight: '#BD5578', coordDark: '#FFF2F6' },
  { id: 'red', name: 'Red', sqLight: '#F4E4E2', sqDark: '#B84A4A', coordLight: '#9C3A3A', coordDark: '#F8ECEA' },
  { id: 'orange', name: 'Orange', sqLight: '#FCEBD5', sqDark: '#CF7A32', coordLight: '#AD6122', coordDark: '#FFF2E3' },
  { id: 'dark-wood', name: 'Dark Wood', sqLight: '#C6A378', sqDark: '#5A3820', coordLight: '#4D2F1A', coordDark: '#E3CCB0' },
  { id: 'burled-wood', name: 'Burled Wood', sqLight: '#E6CCA0', sqDark: '#9B683E', coordLight: '#82542F', coordDark: '#F3E3C8' },
  { id: 'newspaper', name: 'Newspaper', sqLight: '#F3F3F3', sqDark: '#6C6C6C', coordLight: '#525252', coordDark: '#F3F3F3' },
  { id: 'glass', name: 'Glass', sqLight: '#CFD8DC', sqDark: '#546E7A', coordLight: '#425963', coordDark: '#E4EBEE' },
  { id: 'marble', name: 'Marble', sqLight: '#EFEFEF', sqDark: '#8D99A6', coordLight: '#6A7785', coordDark: '#F7F7F7' },
  { id: 'stone', name: 'Stone', sqLight: '#DCDAD5', sqDark: '#7A7872', coordLight: '#5C5A55', coordDark: '#EAE8E4' },
  { id: 'midnight', name: 'Midnight', sqLight: '#4A5260', sqDark: '#232832', coordLight: '#181C24', coordDark: '#B0BAC8' },
];
