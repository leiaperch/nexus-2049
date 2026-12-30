<p align="center"><a href="https://leiaperch.github.io/nexus-2049/"><img src="docs/images/city.jpg" alt="The city of Méridienne seen from above, with its river and six districts" width="100%"></a></p>

<h1 align="center">NEXUS 2049</h1>

<p align="center">Run a city for twenty years without ever building on empty land.<br>
<a href="https://leiaperch.github.io/nexus-2049/">Play in the browser</a> · <a href="https://www.altaxia.fr/projets/nexus-2049/">Project page</a> · <a href="README.fr.md">Lire en français</a></p>

Méridienne is a fictional river port, handed over to an urban operating system after the climate crisis of 2041. You run it from 2049 to 2069. People already live everywhere, so you transform the city building by building, and you live with the consequences.

At the end of the term, the audit office gives you a mark out of 100. The goal is 80. The interface is in French.

| | |
|---|---|
| ![Bridges over the river](docs/images/district.jpg) | ![A square at street level](docs/images/street.jpg) |
| ![The policies to vote on](docs/images/policies.jpg) | ![A district and its figures](docs/images/card.jpg) |

## How a term goes

- **Works.** Pick a building to raise, renovate, plant or convert it. Each job has a price, a duration and effects. You have three crews.
- **The yearly vote.** Three policies come up each year, drawn from a list of 48. You must pass one before January. Some effects are announced, others show up years later.
- **Crises.** Some years, a heatwave, a flood or a cyberattack replaces the vote. No option is comfortable.

What you decide can be seen in the city:

| Decision or figure | What changes |
|---|---|
| Greenery | Trees, planted roofs and greenhouses |
| Density | Extra floors, new buildings, cranes |
| Net emissions | The water level, and the marsh houses rising on their stilts |
| Transport | Trams, trains and river shuttles in motion |
| Pollution | A haze over the district |

![The estuary and its bridges at the end of the day](docs/images/estuary.jpg)

## Controls

Drag to move around, scroll to zoom, click a building or a district to open its card.

| Key | Action |
|---|---|
| Space | Start or pause time |
| Left and right arrows | Go back or forward one year |
| D | Open the policies |
| V | Open the dashboard |
| 1 to 5 | Change the map layer |
| Ctrl + Z | Undo |
| ? | Help |

## How it works

- The simulation is one pure function: the same decisions on the same dates always give the same city. That is what makes undo and going back in time possible. See [`engine.ts`](src/sim/engine.ts).
- The buildings come from a kit made by Python scripts in Blender. See [`tools/blender`](tools/blender).
- The whole city takes about 160 draw calls from above. Traffic and other movements are computed in the vertex shader.
- The resolution drops step by step when the frame rate falls under 40 images per second.
- The interface can be used with the keyboard alone, and respects the reduced motion setting.

The model aims for coherent trade-offs. It is not calibrated on real data and does not predict anything.

## Run it

Node.js 18 or later is required.

```bash
npm install
npm run dev
```

The game opens on http://localhost:5173. It needs WebGL 2, but no server and no account: your term is saved in the browser. Rules, components and limits are detailed in the [design notes](docs/notes.md) (in French).

Built with React, TypeScript, three.js, Framer Motion and Vite.

## Credits and rights

- Design and code: Altaxia
- Typeface: Albert Sans, SIL Open Font License

This repository has no open source licence. You are welcome to read the code and play; please ask before reusing it.
