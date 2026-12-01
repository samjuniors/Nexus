import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function getServerMapsApiKey(): string | null {
  return (
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    null
  )
}

interface GoogleGeocodeApiResponse {
  status: string
  error_message?: string
  results?: Array<{
    formatted_address?: string
    place_id?: string
    geometry?: {
      location?: { lat?: number; lng?: number }
    }
    types?: string[]
  }>
}

/**
 * GET /api/maps/geocode?address=... OR ?lat=...&lng=...
 * Server-side proxy to the official Google Maps Geocoding REST API.
 * Keeps keys out of third-party CORS requests and avoids legacy JS Geocoder usage.
 * Calling GET without query params returns safe configuration status without leaking secrets.
 */
export async function GET(req: NextRequest) {
  const apiKey = getServerMapsApiKey()
  const address = req.nextUrl.searchParams.get('address')?.trim() || ''
  const latParam = req.nextUrl.searchParams.get('lat')
  const lngParam = req.nextUrl.searchParams.get('lng')

  if (!address && (latParam === null || lngParam === null)) {
    return NextResponse.json({
      configured: Boolean(apiKey),
      browserKeyConfigured: Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()),
    })
  }

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          'Google Maps Geocoding API key is not configured on the server. Set GOOGLE_MAPS_API_KEY or NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.',
        configured: false,
      },
      { status: 503 }
    )
  }

  try {
    const params = new URLSearchParams({ key: apiKey })
    if (address) {
      if (address.length > 250) {
        return NextResponse.json({ error: 'Address query is too long.' }, { status: 400 })
      }
      params.set('address', address)
    } else {
      const lat = Number(latParam)
      const lng = Number(lngParam)
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
        return NextResponse.json({ error: 'Invalid latitude or longitude.' }, { status: 400 })
      }
      params.set('latlng', `${lat},${lng}`)
    }

    const url = `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`
    const res = await fetch(url, { cache: 'no-store' })
    const data = (await res.json()) as GoogleGeocodeApiResponse

    if (!res.ok) {
      return NextResponse.json(
        { error: data.error_message || `Geocoding request failed (HTTP ${res.status})` },
        { status: res.status }
      )
    }

    if (data.status === 'ZERO_RESULTS') {
      return NextResponse.json({ results: [], status: 'ZERO_RESULTS' })
    }

    if (data.status !== 'OK') {
      return NextResponse.json(
        {
          error: data.error_message || `Geocoding API returned status ${data.status}`,
          status: data.status,
        },
        { status: 400 }
      )
    }

    const results = (data.results ?? [])
      .slice(0, 5)
      .filter(
        (r) =>
          typeof r.geometry?.location?.lat === 'number' &&
          typeof r.geometry?.location?.lng === 'number'
      )
      .map((r) => ({
        formattedAddress: r.formatted_address || '',
        placeId: r.place_id || null,
        lat: r.geometry!.location!.lat!,
        lng: r.geometry!.location!.lng!,
        types: Array.isArray(r.types) ? r.types : [],
      }))

    return NextResponse.json({ results, status: 'OK' })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Geocoding lookup failed' },
      { status: 500 }
    )
  }
}
