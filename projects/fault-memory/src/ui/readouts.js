export function formatDepthFilter(km) {
  if (!km || km < 1) return "All depths";
  return `${Math.round(km)} – 680 km`;
}

export function formatDepthZone(km) {
  const rounded = `${Math.round(km)} km`;
  if (km < 50) return `${rounded} · Crust`;
  if (km < 150) return `${rounded} · Upper slab`;
  if (km < 350) return `${rounded} · Mid mantle`;
  return `${rounded} · Deep mantle`;
}

// Gutenberg–Richter radiated seismic energy: log10(E in Joules) = 1.5*M + 4.8
// Converted to tons of TNT equivalent (1 ton TNT = 4.184e9 J) for immediate human scale.
export function formatEnergy(mag) {
  const joules = 10 ** (1.5 * mag + 4.8);
  const tons = joules / 4.184e9;
  if (tons >= 1e6) return `${(tons / 1e6).toFixed(1)} Mt TNT`;
  if (tons >= 1e3) return `${Math.round(tons / 1e3).toLocaleString()} kt TNT`;
  return `${Math.round(tons).toLocaleString()} t TNT`;
}

export function usgsUrl(id) {
  return `https://earthquake.usgs.gov/earthquakes/eventpage/${encodeURIComponent(id)}/executive`;
}
