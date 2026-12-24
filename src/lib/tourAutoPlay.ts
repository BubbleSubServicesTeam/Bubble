const SEEN_KEY = 'bubble-tour-autoplay-seen-v1';

export function markTourAutoPlayed() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
}

export function hasAutoPlayedTour(): boolean {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return true; }
}

export const RUN_TOUR_EVENT = 'bubble-run-tour';

export function requestRunTour(tourId: string) {
  window.dispatchEvent(new CustomEvent(RUN_TOUR_EVENT, { detail: { tourId } }));
}
