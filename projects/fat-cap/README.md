# Fat Cap

One graffiti at a time, as large as the screen allows. 167 real tags, each recorded as the movement of a hand between 2009 and 2026, stand as solid letters that you can turn, pull apart by time and watch being written.

Open locally:

```sh
npm install
npm run data   # fetches the recordings once into scripts/cache/
npm run dev
```

## Views

- **Piece** shows the tag in solid letters. The later the hand came by, the further out the paint lies.
- **Time** pulls the letters apart along the seconds they took, first strokes at the back.
- **Live** writes the tag at its recorded speed and then goes on to the next.

Each set of colours stands for a pace, slowest writers first. Within a tag, the paint runs from its first colour where the hand lingered to its last where it flew, and the line widens where it slowed. The outline, the backing, the drips and the flecks are added.

## Data

- [#000000book](https://000000book.com) is an open archive of graffiti motion with about 76,000 tags. Its terms: "Everything is public and free to use."
- `scripts/build-tags.mjs` reads pages from each year, keeps tags that stay legible in fat paint, drops repeats and takes at most 12 a year. It is a selection and not a fair sample of the archive.
- Tags that insult, name politicians, or are doodles, tests or too tangled to read as letters were read by eye and left out. Their numbers are in `scripts/left-out.json`.
- A name appears only when the recording gives one that is not an app's default. Every card links to its recording.
- Recordings made with a phone held sideways are turned upright. dustTag's sideways recordings do not say which way is up, so they are not used.

`public/data/fat-cap.bin` holds each tag's points as four 16-bit numbers: x, y, seconds and speed, with a minus sign on the speed where a stroke starts.

## Controls

Drag to turn, scroll or pinch to come closer. The slider and the arrow button choose the tag.

Space pauses, R resets, 1 to 3 choose a view, N shows the next tag, B Paper, S sound, I About, H hides the controls and P saves a still.
