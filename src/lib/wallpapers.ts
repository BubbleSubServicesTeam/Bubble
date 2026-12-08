export type WallpaperDef = {
  id: string;
  name: string;
  css: string;
  thumb: string;
};

export const WALLPAPERS: WallpaperDef[] = [
  { id: 'none', name: 'None', css: '', thumb: '#f1f5f9' },
  {
    id: 'bubbles',
    name: 'Bubbles',
    css: 'radial-gradient(circle at 20% 20%, rgba(56,189,248,0.10) 0%, transparent 50%), radial-gradient(circle at 80% 60%, rgba(99,102,241,0.08) 0%, transparent 50%), radial-gradient(circle at 50% 90%, rgba(14,165,233,0.06) 0%, transparent 40%)',
    thumb: 'radial-gradient(circle at 20% 20%, rgba(56,189,248,0.3) 0%, transparent 50%), radial-gradient(circle at 80% 60%, rgba(99,102,241,0.2) 0%, transparent 50%), #f1f5f9',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    css: 'linear-gradient(180deg, rgba(14,165,233,0.10) 0%, rgba(6,182,212,0.08) 40%, rgba(20,184,166,0.06) 100%)',
    thumb: 'linear-gradient(180deg, rgba(14,165,233,0.3) 0%, rgba(6,182,212,0.25) 40%, rgba(20,184,166,0.2) 100%), #f1f5f9',
  },
  {
    id: 'midnight',
    name: 'Midnight',
    css: 'radial-gradient(circle at 30% 20%, rgba(59,130,246,0.08) 0%, transparent 50%), radial-gradient(circle at 70% 80%, rgba(99,102,241,0.07) 0%, transparent 50%), #0f172a',
    thumb: 'radial-gradient(circle at 30% 20%, rgba(59,130,246,0.2) 0%, transparent 50%), radial-gradient(circle at 70% 80%, rgba(99,102,241,0.18) 0%, transparent 50%), #1e293b',
  },
];

export function getWallpaperCss(id: string): string {
  if (id.startsWith('custom:')) {
    const url = id.slice(7);
    // No `fixed` attachment: transformed/scrolling containers render fixed
    // backgrounds blurry and pixelated.
    return `url("${url}") center/cover no-repeat`;
  }
  return WALLPAPERS.find(w => w.id === id)?.css ?? '';
}

export function getWallpaperThumb(id: string): string {
  if (id.startsWith('custom:')) {
    const url = id.slice(7);
    return `url("${url}") center/cover`;
  }
  return WALLPAPERS.find(w => w.id === id)?.thumb ?? '#f1f5f9';
}
