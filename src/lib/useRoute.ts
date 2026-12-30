import { useSyncExternalStore } from 'react';

// Screens live in the address (#/add, #/document/<id>), so the phone's own
// back gesture works.
function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

/** Opens a screen without leaving the current one in the history. */
export function replaceRoute(path: string) {
  window.location.replace(`#/${path}`);
}
