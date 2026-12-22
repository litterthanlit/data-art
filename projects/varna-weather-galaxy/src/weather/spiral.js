// The shape the record takes. Pure: no DOM and no three.js, so node can test it.
//
// Time is one unbroken thread, wound three ways at once. One turn is a year, so winter always lies on one
// side and summer on the other. One small coil is a day: the thread swings outward while the air is warmer
// than that day's average and inward while it is cooler, so summer days are wide loops and grey winter days
// are nearly straight. High pressure lifts the thread and storms drag it down.
import { HOURS } from "../../../../shared/weatherRecord.js";

export const FIRST_YEAR = 2015;
export const YEARS = 11;
const DAY_MS = 86400000;
const TAU = Math.PI * 2;

const EYE = 9; // radius where 2015 begins
const REACH = 26; // and how much further out 2025 ends
const COIL = 0.17; // units of coil per °C away from the day's average
const WARMEST_HOUR = 14;
const TYPICAL_PRESSURE = 1010; // hPa at the station
const LIFT = 0.15; // units of height per hPa
const MIDWINTER = 0.04; // the point of the year that sits on the left

const CLIMB_HEIGHT = 42;
const CLIMB_INNER = 6;
const CLIMB_WARMTH = 0.52; // units of radius per °C

export const RANGES = {
  temperature: [-14, 36],
  humidity: [20, 100],
  pressure: [980, 1035],
  wind: [0, 50],
  rain: [0, 5],
};

export function dateOf(day) {
  return new Date(Date.UTC(FIRST_YEAR, 0, 1) + day * DAY_MS);
}

// Years since 2015 began, as a fraction, so every year is one full turn whatever its length.
export function yearsAt(hour) {
  const day = Math.floor(hour / HOURS);
  const year = dateOf(day).getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const length = (Date.UTC(year + 1, 0, 1) - start) / DAY_MS;
  const nth = (dateOf(day) - start) / DAY_MS + (hour % HOURS) / HOURS;
  return year - FIRST_YEAR + nth / length;
}

function angleAt(years) {
  return Math.PI + TAU * (years - MIDWINTER);
}

// Hours of the record that belong to a year, as [first, end).
export function hoursOfYear(year) {
  const hourOf = (y) => ((Date.UTC(y, 0, 1) - Date.UTC(FIRST_YEAR, 0, 1)) / DAY_MS) * HOURS;
  return [hourOf(year), hourOf(year + 1)];
}

// Points are xyz triples, one per hour, with one more at the end so the thread has somewhere to go.
export function windThread(record) {
  const { count } = record;
  const warmth = Float32Array.from(record.temperature, (t) => t / 10);
  const average = smooth(warmth, HOURS);
  const swing = smooth(warmth.map((t, i) => Math.abs(t - average[i]) * 1.57), HOURS * 2);
  const pressure = smooth(Float32Array.from(record.pressure, (p) => p / 10), 13);
  const galaxy = new Float32Array((count + 1) * 3);
  const climb = new Float32Array((count + 1) * 3);

  for (let hour = 0; hour < count; hour += 1) {
    const years = yearsAt(hour);
    const angle = angleAt(years);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const out = (warmth[hour] - average[hour]) * COIL;
    const up = Math.sin((TAU * ((hour % HOURS) - WARMEST_HOUR)) / HOURS) * swing[hour] * COIL;

    const wide = EYE + REACH * (years / YEARS) + out;
    galaxy.set([cos * wide, (pressure[hour] - TYPICAL_PRESSURE) * LIFT + up, sin * wide], hour * 3);

    const warm = CLIMB_INNER + (average[hour] - RANGES.temperature[0]) * CLIMB_WARMTH + out;
    climb.set([cos * warm, (years / YEARS - 0.5) * CLIMB_HEIGHT + up, sin * warm], hour * 3);
  }
  galaxy.copyWithin(count * 3, (count - 1) * 3);
  climb.copyWithin(count * 3, (count - 1) * 3);
  return { count, galaxy, climb };
}

// A moving average over `width` samples, centred. The ends average what there is.
function smooth(values, width) {
  const sums = new Float64Array(values.length + 1);
  values.forEach((value, i) => {
    sums[i + 1] = sums[i] + value;
  });
  const half = width / 2;
  return values.map((_, i) => {
    const from = Math.max(0, Math.round(i - half));
    const to = Math.min(values.length, Math.round(i + half));
    return (sums[to] - sums[from]) / (to - from);
  });
}

/* ---------------------------------------------------------------- days */

export function summariseDays(record) {
  return Array.from({ length: record.count / HOURS }, (_, day) => {
    const from = day * HOURS;
    const of = (column) => record[column].subarray(from, from + HOURS);
    const wind = of("windSpeed");
    const gust = wind.indexOf(Math.max(...wind));
    return {
      low: Math.min(...of("temperature")) / 10,
      high: Math.max(...of("temperature")) / 10,
      humidity: mean(of("humidity")),
      rain: sum(of("rain")) / 10,
      wind: wind[gust] / 10,
      windFrom: record.windFrom[from + gust],
      pressure: mean(of("pressure")) / 10,
      pressureLow: Math.min(...of("pressure")) / 10,
    };
  });
}

// The days that went furthest, for the About sheet.
export function extremeDays(days) {
  const most = (score) => days.reduce((best, day, i) => (score(day) > score(days[best]) ? i : best), 0);
  return [
    { name: "Hottest day", day: most((d) => d.high), key: "high", unit: "°C" },
    { name: "Coldest night", day: most((d) => -d.low), key: "low", unit: "°C" },
    { name: "Strongest wind", day: most((d) => d.wind), key: "wind", unit: "km/h" },
    { name: "Heaviest rain", day: most((d) => d.rain), key: "rain", unit: "mm" },
    { name: "Deepest storm", day: most((d) => -d.pressureLow), key: "pressureLow", unit: "hPa" },
  ];
}

// The middle of each day's coil.
export function dayCentres(points, days) {
  const centres = new Float32Array(days * 3);
  for (let day = 0; day < days; day += 1) {
    for (let hour = 0; hour < HOURS; hour += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        centres[day * 3 + axis] += points[(day * HOURS + hour) * 3 + axis] / HOURS;
      }
    }
  }
  return centres;
}

/* -------------------------------------------------------------- places */

const SEASONS = [
  { title: "Winter", months: [11, 0, 1], middle: 0.04 },
  { title: "Spring", months: [2, 3, 4], middle: 0.29 },
  { title: "Summer", months: [5, 6, 7], middle: 0.54 },
  { title: "Autumn", months: [8, 9, 10], middle: 0.79 },
];

// Label positions just outside the rim, one for each season.
export function seasonPlaces(record) {
  return SEASONS.map(({ title, months, middle }) => {
    const angle = angleAt(YEARS - 1 + middle);
    const inSeason = (hour) => months.includes(dateOf(Math.floor(hour / HOURS)).getUTCMonth());
    const { average, count } = averageWarmth(record, 0, record.count, inSeason);
    const rim = EYE + REACH + 2.4;
    return { title, detail: `${average.toFixed(1)} °C on average`, count, center: [Math.cos(angle) * rim, 0, Math.sin(angle) * rim] };
  });
}

// Label positions up the summer side of the climb, one for each year. First, last and middle come first,
// so they are the ones that stay when space is short.
export function yearPlaces(record) {
  return [0, 10, 5, 2, 8, 1, 3, 4, 6, 7, 9].map((nth) => {
    const years = nth + 0.54;
    const angle = angleAt(years);
    const { average, count } = averageWarmth(record, ...hoursOfYear(FIRST_YEAR + nth));
    return {
      title: String(FIRST_YEAR + nth),
      detail: `${average.toFixed(1)} °C on average`,
      count,
      center: [Math.cos(angle) * 31, (years / YEARS - 0.5) * CLIMB_HEIGHT, Math.sin(angle) * 31],
    };
  });
}

function averageWarmth(record, from, to, keep = () => true) {
  let total = 0;
  let count = 0;
  for (let hour = from; hour < to; hour += 1) {
    if (!keep(hour)) continue;
    total += record.temperature[hour] / 10;
    count += 1;
  }
  return { average: total / count, count };
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function mean(values) {
  return sum(values) / values.length;
}
