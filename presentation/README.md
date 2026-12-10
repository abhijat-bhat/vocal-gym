# Project presentation

`Vocal_Gym_Project_Presentation.pptx` is the project's slide deck (39 slides): the problem, objectives, architecture and implementation, the methodology of each component, the literature review, conclusion and future scope. Its figures come from the research documents and the test suite as of version 0.12 (December 2026); the Raga Coach slides follow sections 10.11–10.14 of `docs/research/raga-conformance-coach.md`. Every slide has speaker notes.

## Rebuilding

`build.cjs` writes the deck with pptxgenjs, in the app's Kolam palette (`DESIGN.md`), using the app's logo (`app/icons/icon-512.png`) and a real gamaka contour from the engine (`contour.json`, made by `node bin/vocal-gym.js kalpana --raga kalyani --aksharas 8 --temp 0 --seed 3 --gamaka full --contour json`).

It needs, outside the project's dependencies:

- `pptxgenjs`, `sharp`, `react`, `react-dom` and `react-icons`, installed here or on `NODE_PATH`;
- `PPTX_SKILL`, the folder of the pptx skill whose `scripts/apply_theme.js` writes the theme's colours into the deck (the slides use theme colours, so without it they come out in Office's stock palette).

```
cd presentation
npm install --no-save pptxgenjs sharp react react-dom react-icons
PPTX_SKILL=/path/to/pptx-skill node build.cjs
```

`render.ps1` exports slides to PNG through PowerPoint on Windows, for checking: `./render.ps1 -deck <full path to the .pptx> -outDir <folder> [-only "1,5"]`.

Edit `build.cjs` and rebuild, rather than editing the deck by hand, so the two stay the same.
