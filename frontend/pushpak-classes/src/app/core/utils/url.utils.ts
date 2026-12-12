import { environment } from '../../../environments/environment';

/**
 * Resolves a backend-relative asset path (e.g. /api/me/photo/{id}?v=...) against the configured API origin.
 */
export function resolveBackendAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const backendBase = environment.apiUrl.replace(/\/api\/?$/, '');
  return `${backendBase}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function extractInitials(fullName: string | null | undefined, fallback: string = 'U'): string {
  const name = (fullName || '').trim();
  if (!name) return fallback;
  return name.split(/\s+/).map(n => n[0]).join('').substring(0, 2).toUpperCase();
}
