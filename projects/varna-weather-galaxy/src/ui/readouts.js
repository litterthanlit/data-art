const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const DATE = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatDate = (date) => DATE.format(date);
export const formatShortDate = (date) => SHORT_DATE.format(date);

export function formatDegrees(value) {
  return `${value.toFixed(1).replace("-", "−")} °C`;
}

export function formatRain(mm) {
  return mm < 0.05 ? "Dry all day" : `${mm.toFixed(1)} mm`;
}

export function formatWind(speed, from) {
  return `${Math.round(speed)} km/h from the ${POINTS[Math.round(from / 45) % 8]}`;
}

export function formatNumber(value) {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 1 }).replace("-", "−");
}

export function archiveUrl(date) {
  const day = date.toISOString().slice(0, 10);
  return `https://open-meteo.com/en/docs/historical-weather-api?latitude=43.2141&longitude=27.9147&start_date=${day}&end_date=${day}`;
}
