import { RANGES } from "../weather/spiral.js";

// What the colour of an hour can stand for. Five stops run from the low end of the range to the high end.
export const LENSES = {
  temperature: {
    name: "Temperature",
    unit: "°C",
    range: RANGES.temperature,
    ramp: ["#d8efff", "#2a63f5", "#4fb0a2", "#ffb347", "#ff2612"],
  },
  humidity: {
    name: "Humidity",
    unit: "%",
    range: RANGES.humidity,
    ramp: ["#ffb35c", "#e9d3a2", "#7cc3a6", "#1f9aa8", "#1c55d6"],
  },
  pressure: {
    name: "Pressure",
    unit: "hPa",
    range: RANGES.pressure,
    ramp: ["#ff3f7d", "#8c4be0", "#5f6f9c", "#d9c08a", "#ffd65c"],
  },
  wind: {
    name: "Wind",
    unit: "km/h",
    range: RANGES.wind,
    ramp: ["#26345e", "#2f79b5", "#5fd0c0", "#e6f7c8", "#ffffff"],
  },
  rain: {
    name: "Rain",
    unit: "mm in an hour",
    range: RANGES.rain,
    ramp: ["#24304d", "#3c7bd6", "#7cc8ff", "#d6f0ff", "#ffffff"],
  },
};
