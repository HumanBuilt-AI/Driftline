// The US 41 lift span sits between the two town centers. Keep this view
// separate from the map location used for weather and the season tracker.
const crossing = { lat: 47.12385, lon: -88.574255 }

export function globeView(site) {
  const distanceKm = Math.hypot(
    (site.lat - crossing.lat) * 111.2,
    (site.lon - crossing.lon) * 75.7,
  )
  const town = /^(Houghton|Hancock)$/i.test(site.name)
  if (distanceKm < (town ? 5 : 0.9)) {
    return {
      center: crossing,
      name: 'Houghton · Hancock',
      radius: 0.34,
      bridge: true,
    }
  }
  return {
    center: site,
    name: [site.name, site.region].filter(Boolean).join(', '),
    radius: 0.5,
    bridge: false,
  }
}
