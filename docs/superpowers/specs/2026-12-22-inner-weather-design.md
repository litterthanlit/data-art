# Inner Weather Design

## Why

The first six pieces share three habits. The data is an object that floats in black. The viewer orbits it from outside. A dashboard frames it. They also do not look like the paintings at litt.design, which are loud, torn and smeared, and sit on white as often as on black.

`Inner Weather` reverses each habit. The viewer stands inside. There is no outside to see. The paint is the artist's own.

## Principles for worlds

These apply to this piece and to the ones after it.

1. **No outside.** The viewer has a body, an eye height and a horizon. Fog hides the edge of the world. No view shows all of it.
2. **Data is geography.** Position means something, so a visitor who gets lost can learn the land.
3. **The artist's hand is the material.** Marks and colour come from the paintings, not from a colour ramp.
4. **The world is alive without you.** It has a clock, weather and sound. If nobody touches it, it continues.
5. **It notices you.** Paint parts, water rings, and a touch sends a gust.
6. **Words wait.** No statistics on screen. A day gives its name when you stand before it.
7. **It must fill a room.** Every world can open as walls and a floor.

## Form

- Each day is a set of 8 to 30 instanced ribbons around one spine. The spine is the running sum of the hourly wind vector and rises with the hours.
- Paintings live in one 15-layer array texture. A stroke samples a band of one painting, stretched along its length. *Current Obsession* also supplies the tear mask for every edge.
- The scene draws twice: once from a mirrored camera for the water, once for the picture. A final pass blurs by distance and humidity, blooms at night and adds grain.
- Sky, fog and water share one `airColour` function, so the horizon dissolves.

## Built to run for months

- `uTime` starts again every hour. Each shader rate completes whole turns in that hour (`turns()` in `shaders/common.js`), so the restart does not show.
- A motion rate is constant over a whole figure. If the rate followed the wind of each hour, neighbouring points would drift apart until the figure crumpled.
- The wind moves rain and foam through an accumulated offset (`uBlown`), never through elapsed time multiplied by the current wind.
- `Pace` lowers resolution only when that helps, raises it again later, and leaves a 30 Hz projector at full resolution.

## Rejected

- **A free camera that can fly.** From above, the ring is visible and the world becomes a chart again.
- **A map or minimap.** The date in the caption is the map.
- **Subtracting the mean wind to exaggerate curls.** The raw path already separates winter (0.87 straightness) from summer (0.71).
- **Pointer lock.** It hides the cursor, asks permission and does not exist on touch screens.

## Known limits

- Frame rate was not measured on a physical GPU. Each pass draws 0.3 to 0.9 million triangles, the most when a storm fills the view, and resolution drops by itself when frames take longer than 24 ms.
- Room mode syncs windows in one browser on one computer.
- The record is a reanalysis of hourly weather at one point, not a station log.
