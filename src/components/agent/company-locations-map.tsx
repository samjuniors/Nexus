'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps'
import {
  Building2,
  Compass,
  Crosshair,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CompanyLocation, CompanyLocationKind } from '@/lib/agent/company-types'
import { cn } from '@/lib/utils'

const MAPS_BROWSER_API_KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim()

const DEFAULT_WORLD_CENTER = { lat: 20, lng: 0 }
const DEFAULT_WORLD_ZOOM = 2

const KIND_META: Record<
  CompanyLocationKind,
  { label: string; pinBg: string; pinBorder: string; pinGlyph: string; dotClass: string }
> = {
  hq: {
    label: 'Headquarters',
    pinBg: '#2563eb',
    pinBorder: '#1d4ed8',
    pinGlyph: '#ffffff',
    dotClass: 'bg-blue-600',
  },
  office: {
    label: 'Office',
    pinBg: '#0d9488',
    pinBorder: '#0f766e',
    pinGlyph: '#ffffff',
    dotClass: 'bg-teal-600',
  },
  warehouse: {
    label: 'Warehouse / Ops',
    pinBg: '#d97706',
    pinBorder: '#b45309',
    pinGlyph: '#ffffff',
    dotClass: 'bg-amber-600',
  },
  client_hub: {
    label: 'Client Hub',
    pinBg: '#7c3aed',
    pinBorder: '#6d28d9',
    pinGlyph: '#ffffff',
    dotClass: 'bg-violet-600',
  },
  market: {
    label: 'Target Market',
    pinBg: '#e11d48',
    pinBorder: '#be123c',
    pinGlyph: '#ffffff',
    dotClass: 'bg-rose-600',
  },
}

interface GeocodeSuggestion {
  formattedAddress: string
  placeId: string | null
  lat: number
  lng: number
  types: string[]
}

function CompanyLocationMarker({
  location,
  selected,
  onSelect,
  onClose,
}: {
  location: CompanyLocation
  selected: boolean
  onSelect: () => void
  onClose: () => void
}) {
  const [markerRef, marker] = useAdvancedMarkerRef()
  const meta = KIND_META[location.kind] ?? KIND_META.office

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: location.lat, lng: location.lng }}
        title={location.label}
        onClick={onSelect}
      >
        <Pin
          background={meta.pinBg}
          borderColor={meta.pinBorder}
          glyphColor={meta.pinGlyph}
          scale={selected ? 1.15 : 1}
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="min-w-44 max-w-64 p-0.5 text-slate-900">
            <div className="text-xs font-semibold leading-snug">{location.label}</div>
            <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
              {meta.label}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-700">{location.address}</p>
            {location.notes && (
              <p className="mt-1 border-t border-slate-200 pt-1 text-[11px] text-slate-600">
                {location.notes}
              </p>
            )}
            <div className="mt-1 font-mono text-[10px] tabular-nums text-slate-400">
              {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  )
}

function MapCameraController({
  focusedLocation,
  draftCoord,
  fitVersion,
  locations,
}: {
  focusedLocation: CompanyLocation | null
  draftCoord: { lat: number; lng: number } | null
  fitVersion: number
  locations: CompanyLocation[]
}) {
  const map = useMap()

  useEffect(() => {
    if (!map || !focusedLocation) return
    map.panTo({ lat: focusedLocation.lat, lng: focusedLocation.lng })
    const currentZoom = map.getZoom() ?? 2
    if (currentZoom < 12) {
      map.setZoom(13)
    }
  }, [map, focusedLocation])

  useEffect(() => {
    if (!map || !draftCoord) return
    map.panTo(draftCoord)
    const currentZoom = map.getZoom() ?? 2
    if (currentZoom < 11) {
      map.setZoom(12)
    }
  }, [map, draftCoord])

  useEffect(() => {
    if (!map || fitVersion === 0 || locations.length === 0) return
    if (locations.length === 1) {
      map.panTo({ lat: locations[0].lat, lng: locations[0].lng })
      map.setZoom(13)
      return
    }
    const bounds = new google.maps.LatLngBounds()
    for (const loc of locations) {
      bounds.extend({ lat: loc.lat, lng: loc.lng })
    }
    map.fitBounds(bounds, 56)
  }, [map, fitVersion, locations])

  return null
}

export function CompanyLocationsMap({
  companyName,
  locations,
  busy,
  onAddLocation,
  onDeleteLocation,
}: {
  companyName: string
  locations: CompanyLocation[]
  busy: boolean
  onAddLocation: (payload: {
    label: string
    kind: CompanyLocationKind
    address: string
    lat: number
    lng: number
    placeId?: string | null
    notes?: string
  }) => Promise<boolean>
  onDeleteLocation: (locationId: string) => Promise<boolean>
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [fitVersion, setFitVersion] = useState(0)

  // Geocode search state
  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([])

  // Pin form state
  const [label, setLabel] = useState('')
  const [kind, setKind] = useState<CompanyLocationKind>('hq')
  const [address, setAddress] = useState('')
  const [latStr, setLatStr] = useState('')
  const [lngStr, setLngStr] = useState('')
  const [placeId, setPlaceId] = useState<string | null>(null)
  const [notes, setNotes] = useState('')

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedId) ?? null,
    [locations, selectedId]
  )

  const draftCoord = useMemo(() => {
    const lat = Number(latStr)
    const lng = Number(lngStr)
    if (
      latStr.trim() === '' ||
      lngStr.trim() === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null
    }
    return { lat, lng }
  }, [latStr, lngStr])

  const initialCenter = useMemo(() => {
    if (locations.length > 0) {
      return { lat: locations[0].lat, lng: locations[0].lng }
    }
    return DEFAULT_WORLD_CENTER
  }, [locations])

  const initialZoom = locations.length > 0 ? 11 : DEFAULT_WORLD_ZOOM

  const handleGeocodeSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const query = searchQuery.trim()
    if (!query) return
    setSearching(true)
    setSearchError(null)
    setSuggestions([])
    try {
      const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(query)}`)
      const data = (await res.json()) as {
        results?: GeocodeSuggestion[]
        error?: string
        status?: string
      }
      if (!res.ok || data.error) {
        setSearchError(data.error || 'Unable to geocode that address.')
        return
      }
      const list = Array.isArray(data.results) ? data.results : []
      if (list.length === 0) {
        setSearchError('No matching geographical location found for that query.')
        return
      }
      setSuggestions(list)
      const first = list[0]
      setAddress(first.formattedAddress)
      setLatStr(first.lat.toFixed(6))
      setLngStr(first.lng.toFixed(6))
      setPlaceId(first.placeId)
      if (!label.trim()) {
        setLabel(query.slice(0, 60))
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Geocoding lookup failed.')
    } finally {
      setSearching(false)
    }
  }

  const handleMapClick = useCallback(async (ev: MapMouseEvent) => {
    const latLng = ev.detail?.latLng
    if (!latLng) return
    setSelectedId(null)
    setLatStr(latLng.lat.toFixed(6))
    setLngStr(latLng.lng.toFixed(6))
    setPlaceId(null)
    setSearchError(null)

    try {
      const res = await fetch(
        `/api/maps/geocode?lat=${encodeURIComponent(String(latLng.lat))}&lng=${encodeURIComponent(String(latLng.lng))}`
      )
      if (!res.ok) return
      const data = (await res.json()) as { results?: GeocodeSuggestion[] }
      const top = data.results?.[0]
      if (top) {
        setAddress(top.formattedAddress)
        setPlaceId(top.placeId)
      }
    } catch {
      /* Reverse geocoding is optional; coordinates remain populated */
    }
  }, [])

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!label.trim() || !draftCoord) return
    const ok = await onAddLocation({
      label: label.trim(),
      kind,
      address: address.trim() || `${draftCoord.lat.toFixed(5)}, ${draftCoord.lng.toFixed(5)}`,
      lat: draftCoord.lat,
      lng: draftCoord.lng,
      placeId,
      notes: notes.trim(),
    })
    if (ok) {
      setLabel('')
      setAddress('')
      setLatStr('')
      setLngStr('')
      setPlaceId(null)
      setNotes('')
      setSuggestions([])
      setSearchQuery('')
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Geographic Address Search & Legend Bar */}
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              {companyName} — Office &amp; Geographic Operations Map
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
            {(Object.keys(KIND_META) as CompanyLocationKind[]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={cn('h-2 w-2 rounded-full', KIND_META[k].dotClass)} />
                {KIND_META[k].label}
              </span>
            ))}
          </div>
        </div>

        <form onSubmit={handleGeocodeSearch} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search an address, city, or office location to geocode and pin..."
              className="h-9 pl-8 text-xs"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={searching || !searchQuery.trim()}
            className="h-9 gap-1.5 whitespace-nowrap text-xs"
          >
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" />
            )}
            Locate Address
          </Button>
          {locations.length > 0 && MAPS_BROWSER_API_KEY && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedId(null)
                setFitVersion((v) => v + 1)
              }}
              className="h-9 whitespace-nowrap text-xs"
            >
              Fit All ({locations.length})
            </Button>
          )}
        </form>

        {searchError && (
          <div className="mt-2 rounded-md border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {searchError}
          </div>
        )}

        {suggestions.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {suggestions.map((s, idx) => (
              <button
                key={`${s.placeId ?? idx}-${s.lat}`}
                type="button"
                onClick={() => {
                  setAddress(s.formattedAddress)
                  setLatStr(s.lat.toFixed(6))
                  setLngStr(s.lng.toFixed(6))
                  setPlaceId(s.placeId)
                }}
                className="rounded-md border border-border bg-background px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                {s.formattedAddress}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Split: Interactive Google Map (left 8 cols) + Saved Sites & Pin Form (right 4 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-8">
          {MAPS_BROWSER_API_KEY ? (
            <div className="h-[460px] w-full">
              <APIProvider apiKey={MAPS_BROWSER_API_KEY}>
                <GoogleMap
                  defaultCenter={initialCenter}
                  defaultZoom={initialZoom}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  gestureHandling="greedy"
                  onClick={(e) => void handleMapClick(e)}
                  className="h-full w-full"
                >
                  <MapCameraController
                    focusedLocation={selectedLocation}
                    draftCoord={draftCoord}
                    fitVersion={fitVersion}
                    locations={locations}
                  />

                  {locations.map((loc) => (
                    <CompanyLocationMarker
                      key={loc.id}
                      location={loc}
                      selected={selectedId === loc.id}
                      onSelect={() => setSelectedId(loc.id)}
                      onClose={() => setSelectedId(null)}
                    />
                  ))}

                  {draftCoord && (
                    <AdvancedMarker position={draftCoord} title="New location preview">
                      <Pin
                        background="#111827"
                        borderColor="#ffffff"
                        glyphColor="#38bdf8"
                        scale={1.05}
                      />
                    </AdvancedMarker>
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            <div className="flex h-[460px] w-full flex-col items-center justify-center bg-muted/20 p-6 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card">
                <MapPin className="h-5 w-5 text-primary" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-foreground">
                Interactive Google Map Ready to Activate
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
                Configure <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> in your environment to render interactive Google Maps with Advanced Markers, click-to-pin, and address geocoding. You can still record and manage company locations on the right.
              </p>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-border bg-muted/20 px-3.5 py-2 text-[11px] text-muted-foreground">
            <span>
              {MAPS_BROWSER_API_KEY
                ? 'Click anywhere on the map to capture coordinates, or search an address above.'
                : 'Saved office and hub coordinates stay synced with Eva CEO context.'}
            </span>
            <span className="font-mono tabular-nums">
              {locations.length} saved site{locations.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {/* Right Column: Add Location Form + Saved Locations Directory */}
        <div className="space-y-4 lg:col-span-4">
          <form
            onSubmit={handleSaveLocation}
            className="space-y-2.5 rounded-lg border border-border bg-card p-3.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Plus className="h-3.5 w-3.5 text-primary" />
              <span>Pin Company Location</span>
            </div>

            <div className="space-y-1">
              <Label htmlFor="loc-label" className="text-[11px]">
                Site Name
              </Label>
              <Input
                id="loc-label"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g., Global HQ, EMEA Sales Hub"
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="loc-kind" className="text-[11px]">
                  Category
                </Label>
                <select
                  id="loc-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as CompanyLocationKind)}
                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  {(Object.keys(KIND_META) as CompanyLocationKind[]).map((k) => (
                    <option key={k} value={k}>
                      {KIND_META[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="loc-notes" className="text-[11px]">
                  Team / Notes
                </Label>
                <Input
                  id="loc-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="loc-address" className="text-[11px]">
                Address
              </Label>
              <Input
                id="loc-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, city, country"
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="loc-lat" className="text-[11px]">
                  Latitude
                </Label>
                <Input
                  id="loc-lat"
                  required
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  value={latStr}
                  onChange={(e) => setLatStr(e.target.value)}
                  placeholder="0.000000"
                  className="h-8 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="loc-lng" className="text-[11px]">
                  Longitude
                </Label>
                <Input
                  id="loc-lng"
                  required
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  value={lngStr}
                  onChange={(e) => setLngStr(e.target.value)}
                  placeholder="0.000000"
                  className="h-8 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={busy || !label.trim() || !draftCoord}
              className="h-8 w-full gap-1.5 text-xs"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
              Save Location to {companyName}
            </Button>
          </form>

          {/* Saved Sites Directory */}
          <div className="rounded-lg border border-border bg-card p-3.5">
            <div className="flex items-center justify-between border-b border-border/70 pb-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                <span>Saved Sites</span>
              </div>
              <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
                {locations.length}
              </span>
            </div>

            {locations.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No offices or target hubs pinned yet. Search an address or click the map to add your first company location.
              </div>
            ) : (
              <div className="mt-2 max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                {locations.map((loc) => {
                  const meta = KIND_META[loc.kind] ?? KIND_META.office
                  const isSelected = selectedId === loc.id
                  return (
                    <div
                      key={loc.id}
                      className={cn(
                        'flex items-start justify-between gap-2 rounded-md border p-2.5 transition-colors',
                        isSelected
                          ? 'border-primary/45 bg-primary/8'
                          : 'border-border/80 bg-background hover:bg-muted/40'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(loc.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <span className={cn('h-2 w-2 shrink-0 rounded-full', meta.dotClass)} />
                          <span className="truncate">{loc.label}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {loc.address}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground/80">
                          {meta.label} · {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (selectedId === loc.id) setSelectedId(null)
                          void onDeleteLocation(loc.id)
                        }}
                        aria-label={`Remove ${loc.label}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
