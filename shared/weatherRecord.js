// The hourly Varna record as a compact file, for the pieces made from it. Whole days, in local time.
export const HOURS = 24;
const MAGIC = "IWTH";
const HEADER_BYTES = 8;
const BYTES_PER_HOUR = 10;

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
