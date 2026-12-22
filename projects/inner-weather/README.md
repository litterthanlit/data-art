# Inner Weather

A world you walk through. Eleven years of hourly weather in Varna stand on still water as 4,018 painted figures, one for each day. The wind of the day draws the figure, and the paint is cut from the paintings at [litt.design](https://www.litt.design/art).

Open locally:

```sh
npm install
npm run dev
```

Then visit:

```text
http://127.0.0.1:5173/
```

## The geography

Time is a place. The angle around the world is the day of the year. The distance from the middle is the year. If you walk clockwise, the seasons turn. If you walk outward, the date stays the same and the year changes. Past 2025 there is only open water.

## What the weather does

| Weather | World |
| --- | --- |
| Wind, hour by hour | The spine of each figure is the path a balloon would fly that day. Winter wind is steady, so winter figures are straight blades. Summer sea breezes turn, so summer figures curl. |
| Total wind in the day | The size of the figure. The storm of 19 November 2023 is the tallest, at 92 metres. |
| Mean temperature | The painting. Twelve paintings are ordered from the coldest twelfth of days to the hottest. |
| Peak wind of 45 km/h or more | *Reaching My Self-Destruction*, which only storms use. |
| Humidity | Dry air tears the edge of a stroke. Humid air makes it wide and softens the distance. |
| Rain | Painted rain, rings on the water, and *Cacophony of the Unsound* in the strokes of wet hours. |
| Hour, date and latitude | The real height of the sun. A world day takes 150 seconds. |
| Pressure | The pitch of the quiet voice each nearby day sings. |

The sky, the water and the sound follow the current hour of the day you stand on.

## Moving

- Drag to look around. Press and hold to walk, then drag to steer. Tap to send a gust.
- Keyboard: arrow keys or WASD to move, `Enter` for a gust, `Space` to pause, `R` to return, `M` for sound, `F` for full screen.
- Do nothing, and after nine seconds the wind carries you along the year towards the largest days.
- With `prefers-reduced-motion`, the wind does not carry you, the figures hold still and the world day takes longer.

## Links to a moment

`?at=2023-11-19T13` opens in front of that day, at that hour. Without it, you arrive on today's date in 2021.

## Showing it in a room

Open one browser window for each projector on the same computer and browser profile. Add the wall to each address:

```text
/inner-weather/?wall=front
/inner-weather/?wall=right
/inner-weather/?wall=back
/inner-weather/?wall=left
/inner-weather/?wall=floor&walls=16:9
```

On the floor window, set `walls` to the shape of your wall projections, so that the floor meets their lower edge.

The windows share one visitor and one clock through a `BroadcastChannel`, so figures cross the corners of the room. Each wall is 90 degrees wide, which is correct for a viewer in the middle of a square room. The front wall leads. To steer the room, also open the page without `?wall`: that window then leads, and it carries the sound.

Keep every window visible, because browsers stop drawing hidden ones. The windows do not sync between computers.

## Data and pigments

- `npm run data` packs the hourly record from `../varna-weather-galaxy/public/data/` into `public/data/inner-weather.bin` (942 KB). The source is the [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api).
- `npm run pigments` downloads the paintings and cuts one 1024 px square from each into `public/pigments/`. It needs `sharp`: run `npm install --no-save sharp` first. `src/world/pigments.js` sets the paintings, their order and their crops.
- `npm test` checks the packed record against its source, the geography, the wind paths, the sun and the resolution control.

This is a data sculpture, not a forecast.
