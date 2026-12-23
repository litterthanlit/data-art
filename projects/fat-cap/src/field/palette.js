// The colours a tag is sprayed in, from the slowest hand to the fastest. Within a tag the fill runs from
// its first colour, where the hand lingered, to its last, where it flew.
export const SCHEMES = [
  { fill: ["#8f979d", "#c9ced1", "#f4f2ea"], side: "#1c39d6", halo: "#00a9e8" },
  { fill: ["#1a34d8", "#0aa2ee", "#a9ecff"], side: "#0a1a7a", halo: "#ffd400" },
  { fill: ["#00806a", "#12c27c", "#d9f24a"], side: "#06463f", halo: "#f4f2ea" },
  { fill: ["#6a1fd0", "#e22fa8", "#ff9ccb"], side: "#35107c", halo: "#23d3c9" },
  { fill: ["#c4141c", "#ff4b1f", "#ffc02e"], side: "#6d0a18", halo: "#f4f2ea" },
  { fill: ["#ff1f7d", "#ff7a1a", "#ffe11a"], side: "#8c0f52", halo: "#19b6f0" },
];
export const OUTLINE = "#0b0a0f";

export const schemeOf = (rank) => SCHEMES[Math.min(SCHEMES.length - 1, Math.floor(rank * SCHEMES.length))];
