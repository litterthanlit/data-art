# Fat Cap

A sculpture made only of graffiti. 597 tags, each recorded as the movement of a hand between 2009 and 2026, are sprayed again as fat strokes that you can turn, enter and watch being written.

Open locally:

```sh
npm install
npm run data   # fetches the recordings once into scripts/cache/
npm run dev
```

## Views

- **Years** winds the tags up in a whirl, from 2009 at its foot to 2026 at its crown.
- **Hands** gathers tags whose hands move alike, through 3D UMAP. It compares direction, curves, corners, lifts, proportions, density and speed, and it does not know what a tag says.
- **Live** lets every hand write its tag at once, each in the seconds it took. Recordings shorter than 2.5 seconds or longer than 40 are held to those limits, and a tag without a clock takes 12.

Colour is the speed of the hand and size is how long the tag took. The line widens where the hand slowed. Drips and flecks are added, with the drips where the hand lingered.

## Data

- [#000000book](https://000000book.com) is an open archive of graffiti motion with about 76,000 tags. Its terms: "Everything is public and free to use."
- `scripts/build-tags.mjs` reads pages from each year, keeps tags that stay legible in fat paint, drops repeats and takes at most 36 a year. It is a selection and not a fair sample of the archive.
- Tags that insult, name politicians, or are doodles or tests were read by eye and left out. Their numbers are in `scripts/left-out.json`.
- A name appears only when the recording gives one that is not an app's default. Every card links to its recording.
- Recordings made with a phone held sideways are turned upright. dustTag's sideways recordings do not say which way is up, so they are not used.

`public/data/fat-cap.bin` holds each tag's place in the cloud, then its points as four 16-bit numbers: x, y, seconds and speed, with a minus sign on the speed where a stroke starts.

## Controls

Drag to turn, scroll or pinch to zoom, point at a tag to see it written and click to hold it. The full list of keys is in the page for screen readers.

Space pauses, R resets, 1 to 3 choose a view, N picks a tag, L labels, B Paper, S sound, I About, H hides the controls and P saves a still.
