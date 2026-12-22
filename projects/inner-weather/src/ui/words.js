import { dateOf } from "../world/almanac.js";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const BEARINGS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export function dateWords(day) {
  return DATE.format(dateOf(day));
}

export function weatherWords(day) {
  const parts = [`${degrees(day.low)} to ${degrees(day.high)}`, `wind to ${Math.round(day.gale)} km/h from the ${BEARINGS[Math.round(day.galeFrom / 45) % 8]}`];
  if (day.rain >= 0.5) parts.push(`${Math.round(day.rain)} mm of rain`);
  return parts.join(", ");
}

function degrees(value) {
  return `${Math.round(value)}°`.replace("-", "−").replace("−0°", "0°");
}

// The days that hold a record, by index.
export function recordDays(days) {
  const records = new Map();
  const claim = (score, words) => {
    let best = 0;
    for (let i = 1; i < days.length; i += 1) if (score(days[i]) > score(days[best])) best = i;
    records.set(best, records.has(best) ? `${records.get(best)} ${words}` : words);
  };
  claim((day) => day.gale, "The strongest wind in eleven years.");
  claim((day) => day.run, "The most wind to pass in one day.");
  claim((day) => -day.run, "The stillest day in eleven years.");
  claim((day) => day.high, "The hottest day in eleven years.");
  claim((day) => -day.low, "The coldest day in eleven years.");
  claim((day) => day.rain, "The wettest day in eleven years.");
  return records;
}
