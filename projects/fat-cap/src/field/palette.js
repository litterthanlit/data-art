// Slowest hand to fastest. On paper the two that would fade into the sheet turn to ink and silver.
const NIGHT = ["#c9ced1", "#2f4dff", "#00a9e8", "#e3201b", "#ff2e88", "#ff6a13", "#ffd400", "#f1ede2"];
const PAPER = ["#17161b", "#1f3be0", "#00a0dc", "#e3201b", "#ff2e88", "#ff6a13", "#ffcf00", "#dedbd2"];

export const inks = (paper) => (paper ? PAPER : NIGHT);
export const inkOf = (rank) => Math.min(7, Math.floor(rank * 8));
export const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
