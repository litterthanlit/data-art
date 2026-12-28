// The temperatures the logo draws, taken from the record behind Varna Weather Galaxy.
// Each value is a mean in °C, and every year is cut into equal parts from 1 January.

const round = (value) => Math.round(value * 10) / 10;

function means({ time, temperature }, parts, keyOf) {
  const sums = new Map();
  time.forEach((stamp, i) => {
    const [year, month, day] = stamp.slice(0, 10).split("-").map(Number);
    const dayOfYear = (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000;
    const part = Math.min(parts - 1, Math.floor((dayOfYear * parts) / 365));
    const key = `${keyOf(year)}/${part}`;
    const sum = sums.get(key) ?? { total: 0, count: 0 };
    sum.total += temperature[i];
    sum.count += 1;
    sums.set(key, sum);
  });
  return (group) => Array.from({ length: parts }, (_, part) => {
    const { total, count } = sums.get(`${group}/${part}`);
    return round(total / count);
  });
}

export function weatherForLogo(hourly) {
  const byYear = means(hourly, 48, (year) => year);
  return {
    YEARS: [2020, 2021, 2022, 2023, 2024, 2025].map(byYear), // 48 parts of each year
    SEASON: means(hourly, 24, () => "all")("all"), // two parts a month, over all eleven years
  };
}
