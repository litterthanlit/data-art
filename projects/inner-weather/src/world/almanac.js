// The weather record and the geography it makes. Pure: no DOM and no three.js, so node can test it.
//
// Time is a place here. The angle around the world is the day of the year and the distance from
// the middle is the year, so walking clockwise moves through the seasons and walking outward stays
// on the same date one year later.

export const HOURS = 24;
export const FIRST_YEAR = 2015;
export const YEARS = 11;
export const INNER_RADIUS = 760;
export const YEAR_GAP = 46;
export const OUTER_RADIUS = INNER_RADIUS + (YEARS - 1) * YEAR_GAP;

const MAGIC = "IWTH";
const HEADER_BYTES = 8;
const BYTES_PER_HOUR = 10;
const TAU = Math.PI * 2;
const DAY_MS = 86400000;
const TYPICAL_RUN = 255; // km of wind that pass Varna on an ordinary day
const SHELTER = 9; // metres the week's wind can push a day off its place

/* ------------------------------------------------------------ the record on disk */

// Six columns, one after another: temperature, pressure, wind speed, wind direction as 16-bit,
// humidity and rain as 8-bit. Fixed-point tenths where the source has one decimal.
export function encodeRecord(hourly) {
  const count = hourly.temperature.length;
  const buffer = new ArrayBuffer(HEADER_BYTES + count * BYTES_PER_HOUR);
  const head = new DataView(buffer);
  for (let i = 0; i < 4; i += 1) head.setUint8(i, MAGIC.charCodeAt(i));
  head.setUint32(4, count, true);
  const c = columns(buffer, count);
  for (let i = 0; i < count; i += 1) {
    c.temperature[i] = Math.round(hourly.temperature[i] * 10);
    c.pressure[i] = Math.round(hourly.pressure[i] * 10);
    c.windSpeed[i] = Math.round(hourly.windSpeed[i] * 10);
    c.windFrom[i] = Math.round(hourly.windDirection[i]);
    c.humidity[i] = Math.round(hourly.humidity[i]);
    c.rain[i] = Math.round(hourly.rain[i] * 10);
  }
  return buffer;
}

export function decodeRecord(buffer) {
  const head = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  const count = head.getUint32(4, true);
  if (magic !== MAGIC || buffer.byteLength !== HEADER_BYTES + count * BYTES_PER_HOUR || count % HOURS) {
    throw new Error("The weather record is damaged");
  }
  return { count, ...columns(buffer, count) };
}

function columns(buffer, count) {
  let offset = HEADER_BYTES;
  const next = (Type) => {
    const column = new Type(buffer, offset, count);
    offset += column.byteLength;
    return column;
  };
  return {
    temperature: next(Int16Array),
    pressure: next(Uint16Array),
    windSpeed: next(Uint16Array),
    windFrom: next(Uint16Array),
    humidity: next(Uint8Array),
    rain: next(Uint8Array),
  };
}

/* ------------------------------------------------------------ dates and places */

export function daysInYear(year) {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS;
}

export function dayIndexOf(year, month, date) {
  return Math.round((Date.UTC(year, month - 1, date) - Date.UTC(FIRST_YEAR, 0, 1)) / DAY_MS);
}

export function dateOf(day) {
  return new Date(Date.UTC(FIRST_YEAR, 0, 1) + day * DAY_MS);
}

// The world has 366 places around it, so a date keeps its bearing in every year. Common years leave
// the place of 29 February empty.
const PLACES = 366;
const LEAP_PLACE = 59;

export function placeOf(day) {
  const year = dateOf(day).getUTCFullYear();
  const nth = day - dayIndexOf(year, 1, 1);
  const place = nth >= LEAP_PLACE && daysInYear(year) < PLACES ? nth + 1 : nth;
  const angle = (TAU * place) / PLACES;
  const radius = INNER_RADIUS + (year - FIRST_YEAR) * YEAR_GAP;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, angle, radius };
}

// The day whose ground this is. Beyond the first and last year the nearest recorded year answers.
export function dayAt(x, z) {
  const ring = clamp(Math.round((Math.hypot(x, z) - INNER_RADIUS) / YEAR_GAP), 0, YEARS - 1);
  return dayOnRing(ring, Math.atan2(z, x));
}

function dayOnRing(ring, angle) {
  const year = FIRST_YEAR + ring;
  const turn = (((angle / TAU) % 1) + 1) % 1;
  const place = Math.round(turn * PLACES) % PLACES;
  return dayIndexOf(year, 1, 1) + (place >= LEAP_PLACE && daysInYear(year) < PLACES ? place - 1 : place);
}

/* ------------------------------------------------------------ the days themselves */

// One figure per day. Its spine is the path a balloon would have flown: every hour's wind added to
// the last, rising as the day goes on. `path` holds x, y, z and twist for each hour, in metres from
// the day's place.
export function composeDays(record) {
  const count = record.count / HOURS;
  const path = new Float32Array(record.count * 4);
  const days = [];
  let driftX = 0;
  let driftZ = 0;

  for (let day = 0; day < count; day += 1) {
    const from = day * HOURS;
    const summary = summarise(record, from);
    const size = clamp(summary.run / TYPICAL_RUN, 0.3, 3.4);
    const height = 7 + 16 * size ** 1.4;
    const metresPerKm = 0.075;

    let x = 0;
    let z = 0;
    let twist = 0;
    let lastAngle = null;
    for (let h = 0; h < HOURS; h += 1) {
      const at = (from + h) * 4;
      path[at] = x;
      path[at + 1] = -0.7 + height * (h / (HOURS - 1)) ** 0.85;
      path[at + 2] = z;
      path[at + 3] = twist;
      const wind = windVector(record, from + h);
      x += wind.x * metresPerKm;
      z += wind.z * metresPerKm;
      const angle = Math.atan2(wind.z, wind.x);
      if (lastAngle !== null) twist += shortestTurn(lastAngle, angle);
      lastAngle = angle;
    }
    // A wrist cannot snap round in an hour, so a sudden shift of wind is spread over its neighbours.
    for (let pass = 0; pass < 2; pass += 1) {
      let before = path[from * 4 + 3];
      for (let h = 1; h < HOURS - 1; h += 1) {
        const at = (from + h) * 4 + 3;
        const here = path[at];
        path[at] = (before + here * 2 + path[at + 4]) / 4;
        before = here;
      }
    }

    const place = placeOf(day);
    days.push({
      ...summary,
      size,
      height,
      // Lean the figure across its own place instead of away from it, moved by the past week's wind.
      x: place.x - x * 0.4 + SHELTER * Math.tanh(driftX / 900),
      z: place.z - z * 0.4 + SHELTER * Math.tanh(driftZ / 900),
      reach: Math.hypot(x, z) * 0.6 + 3,
    });
    driftX = driftX * 0.86 + summary.netX;
    driftZ = driftZ * 0.86 + summary.netZ;
  }

  const byHeat = days.map((_, i) => i).sort((a, b) => days[a].mean - days[b].mean);
  byHeat.forEach((day, rank) => {
    days[day].heat = rank / days.length;
  });
  return { days, path };
}

function summarise(record, from) {
  let run = 0;
  let netX = 0;
  let netZ = 0;
  let low = Infinity;
  let high = -Infinity;
  let total = 0;
  let rain = 0;
  let gale = 0;
  let galeFrom = 0;
  let humidity = 0;
  let pressure = 0;
  for (let i = from; i < from + HOURS; i += 1) {
    const wind = windVector(record, i);
    const speed = record.windSpeed[i] / 10;
    const temperature = record.temperature[i] / 10;
    run += speed;
    netX += wind.x;
    netZ += wind.z;
    low = Math.min(low, temperature);
    high = Math.max(high, temperature);
    total += temperature;
    rain += record.rain[i] / 10;
    humidity += record.humidity[i];
    pressure += record.pressure[i] / 10;
    if (speed > gale) {
      gale = speed;
      galeFrom = record.windFrom[i];
    }
  }
  return {
    run,
    netX,
    netZ,
    low,
    high,
    mean: total / HOURS,
    rain,
    gale,
    galeFrom,
    humidity: humidity / HOURS,
    pressure: pressure / HOURS,
  };
}

// Where the wind blows to, in km/h. East is +x and south is +z, so north is -z.
export function windVector(record, hour) {
  const towards = ((record.windFrom[hour] + 180) * Math.PI) / 180;
  const speed = record.windSpeed[hour] / 10;
  return { x: Math.sin(towards) * speed, z: -Math.cos(towards) * speed };
}

// The weather at one moment, eased between the hours. `clock` runs from 0 to 24.
export function weatherAt(record, day, clock) {
  const hour = Math.min(HOURS - 1, Math.floor(clock));
  const a = day * HOURS + hour;
  const b = Math.min(a + 1, record.count - 1);
  const t = clock - hour;
  const mix = (column, scale) => (column[a] + (column[b] - column[a]) * t) * scale;
  const windA = windVector(record, a);
  const windB = windVector(record, b);
  return {
    temperature: mix(record.temperature, 0.1),
    pressure: mix(record.pressure, 0.1),
    humidity: mix(record.humidity, 1),
    rain: mix(record.rain, 0.1),
    windX: windA.x + (windB.x - windA.x) * t,
    windZ: windA.z + (windB.z - windA.z) * t,
  };
}

// Days whose figures could be seen from here, nearest first.
export function daysAround(days, x, z, range, out = []) {
  out.length = 0;
  const radius = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  for (let ring = 0; ring < YEARS; ring += 1) {
    const ringRadius = INNER_RADIUS + ring * YEAR_GAP;
    if (Math.abs(ringRadius - radius) > range) continue;
    const year = FIRST_YEAR + ring;
    const length = daysInYear(year);
    const first = dayIndexOf(year, 1, 1);
    const centre = dayOnRing(ring, angle) - first;
    const span = Math.min(length >> 1, Math.ceil((range / (TAU * ringRadius)) * length) + 1);
    for (let step = -span; step < (span * 2 >= length ? span : span + 1); step += 1) {
      const day = first + ((centre + step + length) % length);
      const distance = Math.hypot(days[day].x - x, days[day].z - z);
      if (distance <= range + days[day].reach) out.push({ day, distance });
    }
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/* ------------------------------------------------------------ the sun over Varna */

const LATITUDE = (43.2141 * Math.PI) / 180;

// Direction to the sun for a day of the year and a clock time, good to about a degree. The record is
// stamped UTC+3 all year, without the change to winter time, so solar noon stays near 13:09.
export function sunDirection(dayOfYear, clock) {
  const declination = -0.4093 * Math.cos((TAU * (dayOfYear + 10)) / 365);
  const hourAngle = ((clock - 13.15) / 24) * TAU;
  const y = Math.sin(LATITUDE) * Math.sin(declination) + Math.cos(LATITUDE) * Math.cos(declination) * Math.cos(hourAngle);
  const x = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.cos(LATITUDE) * Math.sin(declination) - Math.sin(LATITUDE) * Math.cos(declination) * Math.cos(hourAngle);
  return { x, y, z: -north };
}

export function shortestTurn(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function smoothstep(low, high, value) {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}
