// Sirkuit buatan dibagikan lewat URL ?track=<base64url dari JSON titik kontrol>.

export type TrackPoints = [number, number][];

export function encodeTrackPoints(points: TrackPoints): string {
  return btoa(JSON.stringify(points)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeTrackPoints(encoded: string): TrackPoints | null {
  try {
    const pts = JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')));
    const valid = Array.isArray(pts) && pts.length >= 6 &&
      pts.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
    return valid ? pts : null;
  } catch {
    return null;
  }
}

export function trackLinkUrl(points: TrackPoints): string {
  return `${location.origin}/?track=${encodeTrackPoints(points)}`;
}

export function trackFromCurrentUrl(): TrackPoints | null {
  const param = new URLSearchParams(location.search).get('track');
  return param ? decodeTrackPoints(param) : null;
}
