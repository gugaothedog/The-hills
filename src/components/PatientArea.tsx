import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarCheck,
  Compass,
  List,
  Map as MapIcon,
  Search,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import { DENTAL_SPECIALTIES } from '../domain/devFixtures';
import {
  BRAZIL_CITY_PRESETS,
  HOME_CAROUSEL_RADIUS_KM,
  rotateSponsoredClinics,
  searchAndRankClinics,
  shuffleClinics,
} from '../domain/geo';
import { buildPlacesCacheKey, type GoogleTopRatedPlace } from '../domain/googlePlaces';
import type { ClinicWithDistance } from '../domain/types';
import { useAppStore } from '../services/store';
import { ClinicCard } from './ClinicCard';
import { ClinicProfileModal } from './ClinicProfileModal';
import { GooglePlaceReviewCard } from './GooglePlaceReviewCard';
import { HorizontalCarousel } from './HorizontalCarousel';
import { InteractiveClinicMap } from './InteractiveClinicMap';
import { resolveCurrentLocation, reverseGeocodeCoords } from '../utils/geolocation';
import { safeReadJsonResponse } from '../utils/safeJsonResponse';

export function PatientArea() {
  const {
    visibleClinicsForPatients,
    appointments,
    notifications,
    currentUser,
    adSettings,
    loadingData,
    connectionError,
    patientTab: tab,
    setPatientTab: setTab,
    trackClinicMetric,
    cancelAppointmentByPatient,
    submitReview,
    updateNotificationPrefs,
    requestAccountDeletionLgpd,
    markNotificationRead,
    signInWithGoogle,
  } = useAppStore();

  const [selectedClinic, setSelectedClinic] = useState<ClinicWithDistance | null>(null);

  // Search & Proximity State
  const [searchText, setSearchText] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('');
  const [locationTextFilter, setLocationTextFilter] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [locationLabel, setLocationLabel] = useState('Todo o Brasil (ative o GPS na pesquisa)');
  const [radiusKm, setRadiusKm] = useState<number>(30);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [geoMessageTone, setGeoMessageTone] = useState<'success' | 'info' | 'error'>('success');
  const [locatingGps, setLocatingGps] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [hasConfirmedSearch, setHasConfirmedSearch] = useState(false);
  const [pageSize, setPageSize] = useState(6);

  // Session random seed for carousel randomization + sponsored rotation tick
  const [carouselSeed] = useState<number>(
    () => Math.floor(Math.random() * 1_000_000) + 1
  );
  const [rotationTick, setRotationTick] = useState(0);
  const hasMultipleSponsored = useMemo(
    () => visibleClinicsForPatients.filter((c) => c.isSponsored).length > 1,
    [visibleClinicsForPatients]
  );
  useEffect(() => {
    if (!hasMultipleSponsored || (tab !== 'inicio' && tab !== 'buscar')) {
      return;
    }
    const intervalMs = Math.max(3, adSettings.rotationIntervalSeconds) * 1000;
    const timer = window.setInterval(() => {
      setRotationTick((t) => t + 1);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [adSettings.rotationIntervalSeconds, hasMultipleSponsored, tab]);

  // Mechanical ratchet ("catraquinha") vertical scroll-snap on Home screen
  useEffect(() => {
    const root = document.documentElement;
    if (tab === 'inicio') {
      root.classList.add('odonto-ratchet-scroll');
    } else {
      root.classList.remove('odonto-ratchet-scroll');
    }
    return () => {
      root.classList.remove('odonto-ratchet-scroll');
    };
  }, [tab]);

  // Silently apply GPS on mount if permission was already granted
  useEffect(() => {
    if (userLat !== null || !navigator.geolocation || !navigator.permissions?.query) {
      return;
    }
    let active = true;
    void navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (!active || status.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            if (!active) return;
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            setUserLat(lat);
            setUserLng(lng);
            setLocationTextFilter('');
            const rev = await reverseGeocodeCoords(lat, lng);
            if (!active) return;
            setLocationLabel(rev.label);
          },
          () => {},
          { enableHighAccuracy: false, timeout: 6000, maximumAge: 300_000 }
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userLat]);

  // Real Google Places top-rated clinics in the user's region (primitive deps + quota halt)
  const [googleTopRated, setGoogleTopRated] = useState<GoogleTopRatedPlace[]>([]);
  const [loadingGooglePlaces, setLoadingGooglePlaces] = useState(false);
  const [googlePlacesError, setGooglePlacesError] = useState<string | null>(null);
  const lastFetchedPlacesKeyRef = useRef<string | null>(null);
  const placesHaltedRef = useRef(false);

  const placesQueryKey = useMemo(
    () => buildPlacesCacheKey(userLat, userLng, locationTextFilter || 'Brasil'),
    [userLat, userLng, locationTextFilter]
  );

  useEffect(() => {
    if (placesHaltedRef.current) return;
    if (lastFetchedPlacesKeyRef.current === placesQueryKey) return;

    let cancelled = false;
    lastFetchedPlacesKeyRef.current = placesQueryKey;
    setLoadingGooglePlaces(true);
    setGooglePlacesError(null);

    void fetch('/api/places/top-rated', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: userLat,
        lng: userLng,
        city: locationTextFilter || undefined,
        radiusKm: 25,
      }),
    })
      .then(async (resp) => {
        const parsed = await safeReadJsonResponse<{
          ok?: boolean;
          code?: string;
          places?: GoogleTopRatedPlace[];
          error?: string;
        }>(resp);
        if (cancelled) return;
        const data = parsed.data ?? { error: parsed.error };

        if (resp.status === 429 || data?.code === 'QUOTA_EXHAUSTED') {
          placesHaltedRef.current = true;
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setGooglePlacesError('Limite de consultas de avaliações do Google atingido.');
          return;
        }
        if (resp.status === 403 || resp.status === 400) {
          placesHaltedRef.current = true;
          setGooglePlacesError(
            data?.error || 'Não foi possível carregar as avaliações do Google no momento.'
          );
          return;
        }
        if (!resp.ok || !data.ok) {
          setGooglePlacesError(
            data?.error || 'Não foi possível carregar avaliações do Google para esta região.'
          );
          return;
        }
        setGoogleTopRated(Array.isArray(data.places) ? data.places : []);
      })
      .catch(() => {
        if (!cancelled) {
          setGooglePlacesError('Falha ao conectar para carregar avaliações do Google.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingGooglePlaces(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [placesQueryKey, userLat, userLng, locationTextFilter]);

  // Review state
  const [reviewTargetAptId, setReviewTargetAptId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [aptActionMsg, setAptActionMsg] = useState<string | null>(null);

  // LGPD deletion confirmation
  const [lgpdReason, setLgpdReason] = useState('');
  const [lgpdSent, setLgpdSent] = useState(false);

  const handleUseGps = async (openSearchTab = false) => {
    setGeoMessage(null);
    setLocatingGps(true);
    try {
      const result = await resolveCurrentLocation();
      if (result.ok) {
        setUserLat(result.lat);
        setUserLng(result.lng);
        setLocationTextFilter('');
        setManualAddress('');
        if (result.source === 'gps') {
          setLocationLabel(result.label);
          setGeoMessageTone('success');
          setGeoMessage(`Localização GPS aplicada: ${result.label}.`);
        } else {
          setLocationLabel(`${result.label} (aproximada)`);
          setGeoMessageTone('info');
          setGeoMessage(
            `GPS do navegador bloqueado ou indisponível; localização aproximada aplicada: ${result.label}. Para precisão exata, libere o GPS ou digite seu bairro.`
          );
        }
      } else {
        setGeoMessageTone('error');
        setGeoMessage(result.message);
      }
      if (openSearchTab) setTab('buscar');
    } finally {
      setLocatingGps(false);
    }
  };

  const applyLocationQuery = async (rawAddress: string) => {
    const cleaned = rawAddress.trim();
    if (!cleaned) {
      setLocationTextFilter('');
      return;
    }

    const norm = cleaned
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    const preset = BRAZIL_CITY_PRESETS.find((p) => {
      const lbl = p.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const nb = p.neighborhood.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const ct = p.city.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return lbl.includes(norm) || nb.includes(norm) || ct.includes(norm) || norm.includes(ct) || norm.includes(nb);
    });

    if (preset) {
      setUserLat(preset.lat);
      setUserLng(preset.lng);
      setLocationTextFilter('');
      setLocationLabel(preset.label);
      setGeoMessageTone('success');
      setGeoMessage(`Localização aplicada: ${preset.label}.`);
      return;
    }

    setResolvingAddress(true);
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3000);
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(cleaned)}`,
        { signal: controller.signal }
      );
      window.clearTimeout(timeoutId);
      if (resp.ok) {
        const parsed = await safeReadJsonResponse<
          Array<{ lat: string; lon: string; display_name?: string }>
        >(resp);
        const items = Array.isArray(parsed.data) ? parsed.data : [];
        if (items.length > 0) {
          const lat = Number(items[0].lat);
          const lng = Number(items[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            setUserLat(lat);
            setUserLng(lng);
            setLocationTextFilter('');
            setLocationLabel(cleaned);
            setGeoMessageTone('success');
            setGeoMessage(`Localização aplicada para "${cleaned}" (raio de ${radiusKm} km).`);
            return;
          }
        }
      }
    } catch {
      // Fallback safely to textual match below
    } finally {
      setResolvingAddress(false);
    }

    // Fallback: clear stale coordinates so textual neighborhood/city/address search works across Brazil
    setUserLat(null);
    setUserLng(null);
    setLocationTextFilter(cleaned);
    setLocationLabel(`Localização: ${cleaned}`);
    setGeoMessageTone('info');
    setGeoMessage(`Pesquisando clínicas em "${cleaned}".`);
  };

  const handleConfirmSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (manualAddress.trim()) {
      await applyLocationQuery(manualAddress);
    }
    setPageSize(6);
    setHasConfirmedSearch(true);
  };

  const handleClearFilters = () => {
    setSearchText('');
    setSelectedSpecialty('');
    setLocationTextFilter('');
    setManualAddress('');
    setGeoMessage(null);
    setHasConfirmedSearch(false);
  };

  // Search ranking
  const { organic: organicResults, sponsored: eligibleSponsored } = useMemo(
    () =>
      searchAndRankClinics(visibleClinicsForPatients, {
        queryText: searchText,
        specialty: selectedSpecialty,
        locationText: locationTextFilter,
        userLat,
        userLng,
        radiusKm,
        includeTestClinics: false,
      }),
    [
      visibleClinicsForPatients,
      searchText,
      selectedSpecialty,
      locationTextFilter,
      userLat,
      userLng,
      radiusKm,
    ]
  );

  const rotatedSponsored = useMemo(
    () =>
      rotateSponsoredClinics(
        eligibleSponsored,
        rotationTick,
        adSettings.maxSponsoredPositions
      ),
    [eligibleSponsored, rotationTick, adSettings.maxSponsoredPositions]
  );

  // Home Carousels data (bounded to 30 km when user coordinates are known; nationwide otherwise)
  const homeRanked = useMemo(
    () =>
      searchAndRankClinics(visibleClinicsForPatients, {
        userLat,
        userLng,
        radiusKm: HOME_CAROUSEL_RADIUS_KM,
        includeTestClinics: false,
      }),
    [visibleClinicsForPatients, userLat, userLng]
  );

  // Sponsored clinics stay on top, shuffled within 30 km and rotated fairly
  const homeSponsored = useMemo(() => {
    const shuffledSponsored = shuffleClinics(homeRanked.sponsored, carouselSeed);
    return rotateSponsoredClinics(
      shuffledSponsored,
      rotationTick,
      adSettings.maxSponsoredPositions
    );
  }, [homeRanked.sponsored, carouselSeed, rotationTick, adSettings.maxSponsoredPositions]);

  // Featured clinics randomized
  const homeFeatured = useMemo(
    () =>
      shuffleClinics(
        homeRanked.organic.filter(
          (c) => c.isFeatured || c.planId === 'completo' || c.planId === 'destaque' || c.planId === 'premium'
        ),
        carouselSeed + 17
      ),
    [homeRanked.organic, carouselSeed]
  );

  // Nearby clinics randomized within 30 km
  const homeNearby = useMemo(
    () => shuffleClinics(homeRanked.organic, carouselSeed + 31),
    [homeRanked.organic, carouselSeed]
  );

  const handleOpenClinic = useCallback(
    (clinic: ClinicWithDistance) => {
      trackClinicMetric(clinic.id, 'viewsCount');
      trackClinicMetric(clinic.id, 'clicksCount');
      setSelectedClinic(clinic);
    },
    [trackClinicMetric]
  );

  const myAppointments = useMemo(() => {
    if (!currentUser) return [];
    return appointments.filter((a) => a.patientId === currentUser.uid);
  }, [appointments, currentUser]);

  const myNotifications = useMemo(() => {
    if (!currentUser) return [];
    return notifications.filter((n) => n.recipientId === currentUser.uid);
  }, [notifications, currentUser]);

  const unreadCount = myNotifications.filter((n) => !n.read).length;

  const paginatedOrganic = organicResults.slice(0, pageSize);

  return (
    <div className="space-y-6 pb-24 md:pb-8">
      {connectionError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-sm">
          {connectionError}
        </div>
      )}

      <datalist id="dental-specialties-list">
        {DENTAL_SPECIALTIES.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      {/* TAB 1: INÍCIO (Sleek Search icon trigger + 3 ratchet-locked clinic carousels) */}
      {tab === 'inicio' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3 md:snap-start scroll-mt-20">
            <button
              type="button"
              onClick={() => setTab('buscar')}
              aria-label="Abrir aba de pesquisa de clínicas"
              className="w-full bg-white hover:bg-blue-50/40 border border-slate-200 hover:border-blue-300 rounded-2xl px-4 py-3 shadow-xs flex items-center justify-between gap-3 transition-colors group"
            >
              <span className="inline-flex items-center gap-2.5 text-sm text-slate-600 group-hover:text-slate-900 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Search className="w-4 h-4" />
                </span>
                <span className="truncate font-medium">
                  Pesquisar clínicas, especialidades ou região...
                </span>
              </span>
              <span className="text-xs font-bold text-blue-700 shrink-0 hidden sm:inline">
                Abrir pesquisa
              </span>
            </button>
          </div>

          {loadingData && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
              Carregando clínicas disponíveis...
            </div>
          )}

          {/* Section 1: Clínicas Patrocinadas */}
          {homeSponsored.length > 0 && (
            <HorizontalCarousel
              title="Clínicas patrocinadas"
              badgeText="Patrocinado"
              ratchetLock="start"
            >
              {homeSponsored.map((c) => (
                <ClinicCard key={`spon-${c.id}`} clinic={c} onSelect={handleOpenClinic} />
              ))}
            </HorizontalCarousel>
          )}

          {/* Section 2: Clínicas em Destaque */}
          {adSettings.featuredSectionEnabled && (
            <HorizontalCarousel
              title="Clínicas em destaque"
              ratchetLock="start"
              isEmpty={homeFeatured.length === 0}
              emptyMessage="Nenhuma clínica em destaque aprovada na sua região ainda."
            >
              {homeFeatured.map((c) => (
                <ClinicCard key={`feat-${c.id}`} clinic={c} onSelect={handleOpenClinic} />
              ))}
            </HorizontalCarousel>
          )}

          {/* Section 3: Mais bem avaliadas da sua região (Google Places API New) */}
          <HorizontalCarousel
            title="Mais bem avaliadas da sua região"
            badgeText="Avaliações Google"
            ratchetLock="start"
            isEmpty={!loadingGooglePlaces && googleTopRated.length === 0}
            emptyMessage={
              googlePlacesError ||
              'Nenhuma avaliação do Google encontrada para esta região no momento.'
            }
          >
            {loadingGooglePlaces
              ? [1, 2, 3].map((sk) => (
                  <div
                    key={`gplace-sk-${sk}`}
                    className="w-[288px] sm:w-[320px] h-[220px] shrink-0 snap-start rounded-2xl border border-slate-200 bg-white p-4 animate-pulse space-y-3"
                  >
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                    <div className="h-20 bg-slate-100 rounded-xl w-full" />
                  </div>
                ))
              : googleTopRated.map((place) => (
                  <GooglePlaceReviewCard key={`gplace-${place.id}`} place={place} />
                ))}
          </HorizontalCarousel>

          {/* Section 4: Outras Clínicas Odontológicas */}
          <HorizontalCarousel
            title="Outras clínicas odontológicas"
            ratchetLock="end"
            isEmpty={homeNearby.length === 0}
            emptyMessage="Nenhuma clínica cadastrada nesta região ainda. As clínicas reais aparecerão aqui após verificação e aprovação."
          >
            {homeNearby.map((c) => (
              <ClinicCard key={`near-${c.id}`} clinic={c} onSelect={handleOpenClinic} />
            ))}
          </HorizontalCarousel>
        </div>
      )}

      {/* TAB 2: PESQUISA (Shows nothing underneath until search is confirmed) */}
      {tab === 'buscar' && (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleConfirmSearch(e)}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 whitespace-nowrap shrink-0">
                <Search className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Pesquisar clínicas</span>
              </h2>
              <span className="text-xs text-slate-500 truncate min-w-0">
                {locationLabel}
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label htmlFor="search-specialty" className="block text-xs font-semibold text-slate-700 mb-1">
                  Especialidade desejada
                </label>
                <div className="relative">
                  <input
                    id="search-specialty"
                    type="text"
                    list="dental-specialties-list"
                    value={selectedSpecialty}
                    onChange={(e) => setSelectedSpecialty(e.target.value)}
                    placeholder="Ex.: Ortodontia, Implante, Canal..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 pr-14 text-base sm:text-sm"
                  />
                  {selectedSpecialty && (
                    <button
                      type="button"
                      onClick={() => setSelectedSpecialty('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="search-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome da clínica ou termo (opcional)
                </label>
                <input
                  id="search-name"
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Ex.: Sorriso, Clínica Odonto..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-base sm:text-sm"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-1">
                <label htmlFor="manual-loc" className="block text-xs font-semibold text-slate-700 mb-1">
                  Sua localização
                </label>
                <div className="flex gap-2">
                  <input
                    id="manual-loc"
                    type="text"
                    value={manualAddress}
                    onChange={(e) => setManualAddress(e.target.value)}
                    placeholder="Bairro, cidade, rua ou CEP"
                    className="flex-1 min-h-[44px] rounded-xl border border-slate-300 px-3 text-base sm:text-sm min-w-0"
                  />
                  <button
                    type="button"
                    disabled={locatingGps}
                    onClick={() => handleUseGps(false)}
                    title="Usar minha localização atual por GPS"
                    className="min-h-[44px] px-3 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold hover:bg-blue-100 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                  >
                    <Compass className="w-4 h-4" />
                    <span>{locatingGps ? 'GPS...' : 'Meu GPS'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Specialty Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedSpecialty('')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                  !selectedSpecialty
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                }`}
              >
                Todas
              </button>
              {DENTAL_SPECIALTIES.map((spec) => {
                const active = selectedSpecialty.toLowerCase() === spec.toLowerCase();
                return (
                  <button
                    key={`chip-${spec}`}
                    type="button"
                    onClick={() => setSelectedSpecialty(active ? '' : spec)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}
            </div>

            {/* Radius + Primary Confirm Search Button */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end justify-between gap-3">
              <div>
                <label htmlFor="radius-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  Raio de busca
                </label>
                <select
                  id="radius-select"
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold tabular-nums"
                >
                  <option value={2}>Até 2 km</option>
                  <option value={5}>Até 5 km</option>
                  <option value={10}>Até 10 km</option>
                  <option value={15}>Até 15 km</option>
                  <option value={25}>Até 25 km</option>
                  <option value={30}>Até 30 km</option>
                  <option value={50}>Até 50 km</option>
                </select>
              </div>

              <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                {(hasConfirmedSearch || searchText || selectedSpecialty || manualAddress || locationTextFilter) && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="submit"
                  disabled={resolvingAddress}
                  className="min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 sm:flex-initial transition-colors disabled:opacity-60"
                >
                  <Search className="w-4 h-4" />
                  <span>{resolvingAddress ? 'Pesquisando...' : 'Confirmar pesquisa'}</span>
                </button>
              </div>
            </div>

            {geoMessage && (
              <p
                className={`text-xs font-medium ${
                  geoMessageTone === 'error'
                    ? 'text-red-700'
                    : geoMessageTone === 'info'
                      ? 'text-amber-700'
                      : 'text-blue-700'
                }`}
              >
                {geoMessage}
              </p>
            )}
          </form>

          {/* Results & Map appear ONLY after the user confirms the search */}
          {hasConfirmedSearch && (
            <div className="space-y-5">
              {/* View Switcher (Lista / Mapa) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  {organicResults.length} clínica(s) encontrada(s) · Referência: {locationLabel}
                </span>
                <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 h-10 items-center">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                      viewMode === 'list' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    Lista
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('map')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                      viewMode === 'map' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Mapa
                  </button>
                </div>
              </div>

              {/* Sponsored Banner inside matching search radius & criteria */}
              {rotatedSponsored.length > 0 && viewMode === 'list' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-bold text-slate-900">
                      Patrocinado na sua região (raio de {radiusKm} km)
                    </span>
                    <span>Rodízio automático ativo</span>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {rotatedSponsored.map((c) => (
                      <ClinicCard
                        key={`search-spon-${c.id}`}
                        clinic={c}
                        onSelect={handleOpenClinic}
                        variant="list"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Results View: Map or Organic Distance-Sorted List */}
              {viewMode === 'map' ? (
                <InteractiveClinicMap
                  clinics={organicResults}
                  userLat={userLat}
                  userLng={userLng}
                  radiusKm={radiusKm}
                  onSelectClinic={handleOpenClinic}
                />
              ) : (
                <div className="space-y-4">
                  {paginatedOrganic.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
                      <p className="text-sm font-semibold text-slate-800">
                        Nenhuma clínica encontrada dentro do raio e filtros selecionados.
                      </p>
                      <p className="text-xs text-slate-500">
                        Tente ampliar o raio de busca ou limpar os filtros acima.
                      </p>
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {paginatedOrganic.map((c) => (
                        <ClinicCard
                          key={`org-${c.id}`}
                          clinic={c}
                          onSelect={handleOpenClinic}
                          variant="list"
                        />
                      ))}
                    </div>
                  )}

                  {organicResults.length > pageSize && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setPageSize((s) => s + 6)}
                        className="px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        Carregar mais clínicas ({organicResults.length - pageSize} restantes)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MEUS AGENDAMENTOS */}
      {tab === 'agendamentos' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-blue-700" />
              Meus agendamentos
            </h2>
          </div>

          {aptActionMsg && (
            <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl p-3 text-xs font-medium">
              {aptActionMsg}
            </div>
          )}

          {!currentUser ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm text-slate-600">
                Entre com sua conta para consultar e gerenciar seus agendamentos.
              </p>
              <button
                type="button"
                onClick={() => void signInWithGoogle('patient')}
                className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
              >
                Entrar com Google
              </button>
            </div>
          ) : myAppointments.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-800">
                Você ainda não possui consultas agendadas.
              </p>
              <button
                type="button"
                onClick={() => setTab('buscar')}
                className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                Buscar clínicas próximas
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {myAppointments.map((apt) => {
                const statusLabels: Record<string, string> = {
                  pending: 'Aguardando confirmação',
                  confirmed: 'Confirmado',
                  canceled_patient: 'Cancelado por você',
                  canceled_clinic: 'Cancelado pela clínica',
                  completed: 'Atendimento concluído',
                };
                return (
                  <div
                    key={apt.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">
                          {apt.clinicName || apt.clinicId}
                        </span>
                        <span className="text-xs font-semibold text-blue-700">
                          · {statusLabels[apt.status] ?? apt.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {apt.date} às {apt.timeSlot} · {apt.specialty}
                        {apt.professionalName ? ` · ${apt.professionalName}` : ''}
                      </p>
                      {apt.notes && (
                        <p className="text-xs text-slate-500">Obs.: {apt.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {(apt.status === 'pending' || apt.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await cancelAppointmentByPatient(apt.id);
                            setAptActionMsg(
                              res.ok
                                ? 'Agendamento cancelado com sucesso.'
                                : res.error || 'Não foi possível cancelar.'
                            );
                          }}
                          className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50"
                        >
                          Cancelar consulta
                        </button>
                      )}

                      {apt.status === 'completed' && !apt.reviewed && (
                        <button
                          type="button"
                          onClick={() => setReviewTargetAptId(apt.id)}
                          className="px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 inline-flex items-center gap-1.5"
                        >
                          <Star className="w-3.5 h-3.5" />
                          Avaliar clínica
                        </button>
                      )}

                      {apt.reviewed && (
                        <span className="text-xs font-medium text-emerald-700">
                          Avaliação enviada
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Review Inline Form */}
          {reviewTargetAptId && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const apt = myAppointments.find((a) => a.id === reviewTargetAptId);
                if (!apt) return;
                const res = await submitReview({
                  clinicId: apt.clinicId,
                  appointmentId: apt.id,
                  rating: reviewRating,
                  comment: reviewComment,
                });
                if (res.ok) {
                  setReviewTargetAptId(null);
                  setReviewComment('');
                  setAptActionMsg('Obrigado! Sua avaliação foi registrada.');
                } else {
                  setAptActionMsg(res.error || 'Erro ao enviar avaliação.');
                }
              }}
              className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">Avaliar atendimento concluído</h3>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReviewRating(n)}
                    aria-label={`Nota ${n}`}
                    className={`w-9 h-9 rounded-lg border text-xs font-bold ${
                      reviewRating >= n
                        ? 'bg-amber-400 border-amber-500 text-slate-950'
                        : 'bg-white border-slate-300 text-slate-500'
                    }`}
                  >
                    {n}★
                  </button>
                ))}
              </div>
              <textarea
                required
                minLength={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Conte como foi seu atendimento na clínica..."
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm min-h-[80px]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  Enviar avaliação
                </button>
                <button
                  type="button"
                  onClick={() => setReviewTargetAptId(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 4: NOTIFICAÇÕES & CONTA / LGPD */}
      {tab === 'perfil' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Notification Inbox & FCM Preferences */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-blue-700" />
                Notificações ({myNotifications.length})
              </h2>
            </div>

            {myNotifications.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhuma notificação recente. Você será avisado sobre confirmações, cancelamentos e lembretes.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {myNotifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      n.read ? 'bg-white border-slate-200' : 'bg-blue-50/70 border-blue-200'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{n.title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{n.body}</div>
                  </button>
                ))}
              </div>
            )}

            {currentUser && (
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <h3 className="text-xs font-bold text-slate-900">
                  Preferências de notificação (Firebase Cloud Messaging)
                </h3>
                {(
                  [
                    ['bookingConfirmed', 'Confirmação de consulta'],
                    ['bookingCanceled', 'Cancelamentos'],
                    ['reminders', 'Lembretes de atendimento'],
                    ['scheduleChanges', 'Alterações na agenda'],
                    ['adminNotices', 'Avisos administrativos'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between text-xs text-slate-700 py-1 cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={currentUser.notificationPrefs[key]}
                      onChange={(e) =>
                        void updateNotificationPrefs({
                          ...currentUser.notificationPrefs,
                          [key]: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-blue-700"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Privacy & LGPD Account Deletion */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-blue-700" />
              Privacidade e LGPD
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Em conformidade com a Lei Geral de Proteção de Dados (LGPD), seus dados pessoais e agendamentos são protegidos por regras de acesso por usuário no Firebase. Você pode solicitar a exclusão da sua conta abaixo, respeitando obrigações legais e registros fiscais obrigatórios.
            </p>

            {currentUser?.deletionRequestedAt || lgpdSent ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                Solicitação de exclusão LGPD registrada em{' '}
                {currentUser?.deletionRequestedAt?.slice(0, 10) || 'hoje'}.
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await requestAccountDeletionLgpd(lgpdReason);
                  setLgpdSent(true);
                }}
                className="space-y-3"
              >
                <label htmlFor="lgpd-reason" className="block text-xs font-semibold text-slate-700">
                  Motivo da solicitação de exclusão (opcional)
                </label>
                <input
                  id="lgpd-reason"
                  type="text"
                  value={lgpdReason}
                  onChange={(e) => setLgpdReason(e.target.value)}
                  placeholder="Ex.: Não utilizarei mais a plataforma"
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={!currentUser}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 text-rose-700 text-xs font-semibold hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Solicitar exclusão da conta (LGPD)
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Clinic Profile & Booking Modal */}
      {selectedClinic && (
        <ClinicProfileModal
          clinic={selectedClinic}
          onClose={() => setSelectedClinic(null)}
          onBooked={() => {
            setSelectedClinic(null);
            setTab('agendamentos');
          }}
        />
      )}
    </div>
  );
}
