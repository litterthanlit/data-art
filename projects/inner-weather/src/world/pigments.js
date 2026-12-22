// The paintings this world is made of. The first twelve are ordered from the coldest days to the
// hottest, and each covers a twelfth of the record. The last three belong to weather, not heat.
// `crop` is the square taken from the original, as fractions of its short side: x, y, size.
export const PIGMENTS = [
  { slug: "current-obsession", file: "current-obsession-landscape.jpg", title: "Current Obsession", crop: [0.2, 0.02, 0.95] },
  { slug: "shattered", file: "shattered.jpg", title: "Shattered", crop: [0.03, 0.15, 0.95] },
  { slug: "compulsive-panic", file: "compulsive-panic.jpeg", title: "Compulsive Panic", crop: [0.1, 0.03, 0.88] },
  { slug: "buzz", file: "buzz.jpg", title: "Buzz", crop: [0.24, 0.08, 0.78] },
  { slug: "unfiltered-projections", file: "unfiltered-projections.jpg", title: "Unfiltered Projections", crop: [0.12, 0.01, 0.98] },
  { slug: "emptiness-surrounding-me", file: "emptiness-surrounding-me.jpg", title: "Emptiness Surrounding Me", crop: [0.01, 0.2, 0.98] },
  { slug: "gust-came-through-like-spring", file: "gust-came-through-like-spring.jpg", title: "Gust Came Through Like Spring", crop: [0.2, 0.01, 0.98] },
  { slug: "seeing-through-the-noise", file: "seeing-through-the-noise.jpg", title: "Seeing Through the Noise", crop: [0.16, 0.01, 0.98] },
  { slug: "whats-better-than-chaos", file: "whats-better-than-chaos.jpg", title: "What's Better Than Chaos", crop: [0.1, 0.02, 0.95] },
  { slug: "untitled-i", file: "untitled-i.jpg", title: "Untitled I", crop: [0.02, 0.2, 0.95] },
  { slug: "untitled-iv", file: "untitled-iv.jpg", title: "Untitled IV", crop: [0.2, 0.02, 0.95] },
  { slug: "anarchy", file: "anarchy.jpg", title: "Anarchy", crop: [0.02, 0.4, 0.96] },
  { slug: "reaching-my-self-destruction", file: "reaching-my-self-destruction.jpg", title: "Reaching My Self-Destruction", crop: [0.05, 0.01, 0.98] },
  { slug: "cacophony-of-the-unsound", file: "cacophony-of-the-unsound.jpg", title: "Cacophony of the Unsound", crop: [0.2, 0.01, 0.98] },
  { slug: "distorted-light", file: "distorted-light.jpg", title: "Distorted Light", crop: [0.01, 0.1, 0.98] },
];

export const HEAT_LAYERS = 12;
export const STORM_LAYER = 12;
export const RAIN_LAYER = 13;
export const DUSK_LAYER = 14;
// High-contrast ink on paper. Its light and dark tear the edge of every stroke.
export const TEAR_LAYER = 0;
