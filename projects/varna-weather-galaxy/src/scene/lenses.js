import { RANGES } from "../weather/spiral.js";

// What the colour of an hour can stand for. Five stops run from the low end of the range to the high end,
// `ramp` for light in the dark and `ink` for paper.
export const LENSES = {
  temperature: {
    name: "Temperature",
    unit: "°C",
    range: RANGES.temperature,
    ramp: ["#d8efff", "#2a63f5", "#4fb0a2", "#ffb347", "#ff2612"],
    ink: ["#33107a", "#1378f2", "#0f9a7e", "#ea8600", "#d8260c"],
  },
  humidity: {
    name: "Humidity",
    unit: "%",
    range: RANGES.humidity,
    ramp: ["#ffb35c", "#e9d3a2", "#7cc3a6", "#1f9aa8", "#1c55d6"],
    ink: ["#dd6a08", "#cf9a34", "#3fa87c", "#0a8aa0", "#143fc0"],
  },
  pressure: {
    name: "Pressure",
    unit: "hPa",
    range: RANGES.pressure,
    ramp: ["#ff3f7d", "#8c4be0", "#5f6f9c", "#d9c08a", "#ffd65c"],
    ink: ["#d8125a", "#7a35d6", "#7f8cb4", "#c0922a", "#b86200"],
  },
  wind: {
    name: "Wind",
    unit: "km/h",
    range: RANGES.wind,
    ramp: ["#26345e", "#2f79b5", "#5fd0c0", "#e6f7c8", "#ffffff"],
    ink: ["#a9bfd6", "#5aa5c4", "#148f8a", "#1b5a86", "#1a1550"],
  },
  rain: {
    name: "Rain",
    unit: "mm in an hour",
    range: RANGES.rain,
    ramp: ["#24304d", "#3c7bd6", "#7cc8ff", "#d6f0ff", "#ffffff"],
    ink: ["#b7c2d3", "#6fa6e6", "#2a68d4", "#173f9c", "#0c1450"],
  },
};
