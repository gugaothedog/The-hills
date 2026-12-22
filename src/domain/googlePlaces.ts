export interface GoogleReviewAuthorAttribution {
  displayName: string;
  uri?: string;
  photoUri?: string;
}

export interface GooglePlaceReviewSnippet {
  rating: number | null;
  text: string;
  relativePublishTimeDescription?: string;
  authorAttribution: GoogleReviewAuthorAttribution;
}

export interface GoogleTopRatedPlace {
  id: string;
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  rating: number;
  userRatingCount: number;
  placeUri: string;
  reviewsUri?: string;
  topReview: GooglePlaceReviewSnippet | null;
}

interface RawGoogleReview {
  rating?: unknown;
  text?: { text?: unknown };
  originalText?: { text?: unknown };
  relativePublishTimeDescription?: unknown;
  authorAttribution?: {
    displayName?: unknown;
    uri?: unknown;
    photoUri?: unknown;
  };
}

interface RawGooglePlace {
  id?: unknown;
  displayName?: { text?: unknown };
  shortFormattedAddress?: unknown;
  formattedAddress?: unknown;
  location?: { latitude?: unknown; longitude?: unknown };
  rating?: unknown;
  userRatingCount?: unknown;
  googleMapsUri?: unknown;
  googleMapsLinks?: {
    placeUri?: unknown;
    reviewsUri?: unknown;
  };
  reviews?: unknown;
}

export function buildPlacesCacheKey(
  lat?: number | null,
  lng?: number | null,
  city?: string
): string {
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    // ~1.1km grid to avoid burning quota on minor GPS jitter
    return `geo:${lat.toFixed(2)},${lng.toFixed(2)}`;
  }
  const cleanCity = (city || 'Brasil')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return `city:${cleanCity || 'brasil'}`;
}

export function normalizeAndSortGooglePlaces(
  rawPlaces: unknown[]
): GoogleTopRatedPlace[] {
  if (!Array.isArray(rawPlaces)) return [];

  const normalized: GoogleTopRatedPlace[] = [];

  for (const raw of rawPlaces) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as RawGooglePlace;
    const id = typeof p.id === 'string' ? p.id.trim() : '';
    const name =
      typeof p.displayName?.text === 'string' ? p.displayName.text.trim() : '';
    const rating = typeof p.rating === 'number' && Number.isFinite(p.rating) ? p.rating : null;
    const userRatingCount =
      typeof p.userRatingCount === 'number' && Number.isFinite(p.userRatingCount)
        ? Math.max(0, Math.round(p.userRatingCount))
        : 0;

    if (!id || !name || rating === null || rating <= 0) {
      continue;
    }

    const address =
      typeof p.shortFormattedAddress === 'string' && p.shortFormattedAddress.trim()
        ? p.shortFormattedAddress.trim()
        : typeof p.formattedAddress === 'string'
          ? p.formattedAddress.trim()
          : '';

    const lat =
      typeof p.location?.latitude === 'number' && Number.isFinite(p.location.latitude)
        ? p.location.latitude
        : null;
    const lng =
      typeof p.location?.longitude === 'number' && Number.isFinite(p.location.longitude)
        ? p.location.longitude
        : null;

    const placeUri =
      typeof p.googleMapsLinks?.placeUri === 'string' && p.googleMapsLinks.placeUri.trim()
        ? p.googleMapsLinks.placeUri.trim()
        : typeof p.googleMapsUri === 'string' && p.googleMapsUri.trim()
          ? p.googleMapsUri.trim()
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(id)}`;

    const reviewsUri =
      typeof p.googleMapsLinks?.reviewsUri === 'string' && p.googleMapsLinks.reviewsUri.trim()
        ? p.googleMapsLinks.reviewsUri.trim()
        : undefined;

    let topReview: GooglePlaceReviewSnippet | null = null;
    if (Array.isArray(p.reviews)) {
      const candidates = p.reviews
        .filter((r): r is RawGoogleReview => Boolean(r && typeof r === 'object'))
        .map((r) => {
          const text =
            typeof r.text?.text === 'string' && r.text.text.trim()
              ? r.text.text.trim()
              : typeof r.originalText?.text === 'string'
                ? r.originalText.text.trim()
                : '';
          const authorName =
            typeof r.authorAttribution?.displayName === 'string' &&
            r.authorAttribution.displayName.trim()
              ? r.authorAttribution.displayName.trim()
              : 'Usuário do Google';
          const authorUri =
            typeof r.authorAttribution?.uri === 'string' && r.authorAttribution.uri.trim()
              ? r.authorAttribution.uri.trim()
              : undefined;
          const authorPhoto =
            typeof r.authorAttribution?.photoUri === 'string' &&
            r.authorAttribution.photoUri.trim()
              ? r.authorAttribution.photoUri.trim()
              : undefined;
          const reviewRating =
            typeof r.rating === 'number' && Number.isFinite(r.rating) ? r.rating : null;
          const relTime =
            typeof r.relativePublishTimeDescription === 'string'
              ? r.relativePublishTimeDescription.trim()
              : undefined;

          return {
            rating: reviewRating,
            text,
            relativePublishTimeDescription: relTime,
            authorAttribution: {
              displayName: authorName,
              uri: authorUri,
              photoUri: authorPhoto,
            },
          };
        })
        .filter((r) => r.text.length > 0 || r.rating !== null);

      candidates.sort((a, b) => {
        const scoreA = (a.text.length > 0 ? 10 : 0) + (a.rating ?? 0);
        const scoreB = (b.text.length > 0 ? 10 : 0) + (b.rating ?? 0);
        return scoreB - scoreA;
      });

      if (candidates.length > 0) {
        topReview = candidates[0];
      }
    }

    normalized.push({
      id,
      name,
      address,
      lat,
      lng,
      rating,
      userRatingCount,
      placeUri,
      reviewsUri,
      topReview,
    });
  }

  // Sort by highest rating first, then by number of Google reviews (bayesian-friendly tie-break)
  return normalized.sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return b.userRatingCount - a.userRatingCount;
  });
}
