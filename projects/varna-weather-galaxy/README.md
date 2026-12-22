# Varna Weather Galaxy

Eleven years of hourly weather over Varna, on the Black Sea, wound into one unbroken thread. It holds all 96,432 hours from 1 January 2015 to 31 December 2025.

## Reading it

- **One turn is a year.** The years lie one outside the other, so winter always falls on one side and summer on the other.
- **One coil is a day.** The thread swings out while the air is warmer than that day's average and back in at night. Clear summer days make wide loops. Grey winter days are nearly straight.
- **Height is pressure.** Settled air lifts the thread and storms drag it down.
- **Colour** is temperature, humidity, pressure, wind or rain, on a fixed scale.
- **Light** picks out rain. Humid air loosens the thread into mist. A bright trail marks the hour being read.

| View | What it shows |
| --- | --- |
| Galaxy | The years side by side, seen from above |
| Climb | The years stacked, with warmth setting how far out they reach |
| Storm | Each hour carried off along its own recorded wind |

## Interaction

- Point at a coil for its date and temperatures. Click it to open the day, and its 24 hours light up in turn.
- Drag to orbit, scroll or pinch to zoom.
- The slider keeps one year lit. The menu above the legend changes what the colour shows.
- **Sound** plays wind, rain and a low drone that follow the hour being read.
- The About panel lists the hottest, coldest, windiest, wettest and deepest-pressure days, and takes you to them.
- Keys: `Space` plays or pauses the tour of the views, `1` to `3` choose a view, `N` opens a day at random, `F` full screen, `S` sound, `C` colour, `L` labels, `P` saves a 3840 px image, `R` resets the view, arrows turn, `+` and `-` zoom, `I` About, `Esc` closes.

## Run it

```sh
npm install
npm run dev
npm test
```

## Data

The [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api), at 43.2141° N, 27.9147° E, in local time.

- `data/varna-weather-2015-2025.json` is the record as fetched. Inner Weather is built from it too.
- `public/data/varna-weather.bin` is what the page loads: the same hours in 942 KB instead of 6.6 MB. The format is in `shared/weatherRecord.js`.
- `npm run data` fetches the record and packs it. `npm run pack` only packs it.

## How it is built

- `src/weather/spiral.js` turns the record into the thread. It has no DOM or three.js, so `npm test` checks it in Node.
- `src/scene/shaders.js` draws each hour as five grains of light (three on phones) and moves them on the GPU. Changing the colour, the year or the view uploads nothing.
- `src/scene/GalaxyScene.js` extends `shared/Sculpture.js`, which also runs Fault Memory, Resonant Archive and Latent Archive.
