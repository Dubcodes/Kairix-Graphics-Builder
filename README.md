# Kairix Graphics Builder

Kairix Graphics Builder is a Docker-ready web app for designing animated transparent charts, stats, callouts, paths, and on-screen video graphics for editing, YouTube, and livestream workflows.

## Quick Start

The easiest install path is Docker Compose. From any machine with Docker installed:

```bash
git clone <your-repo-url> Kairix-Graphics-Builder
cd Kairix-Graphics-Builder
bash scripts/install.sh
```

That one command creates `.env` from `.env.example`, builds the image, starts the service, and prints the URLs.

To start it again later:

```bash
bash scripts/start.sh
```

To stop it without deleting saved data:

```bash
bash scripts/stop.sh
```

To update a cloned copy:

```bash
bash scripts/update.sh
```

To save and push your own edits later:

```bash
bash scripts/git-save.sh "Describe the update"
```

Set a different host port by editing `.env`:

```bash
APP_PORT=3010
IMAGE_NAME=kairix-graphics-builder:local
CONTAINER_NAME=kairix-graphics-builder
```

## Pages

- Controller: `http://localhost:3010/controller`
- OBS/browser source: `http://localhost:3010/gfx`
- Chart browser: `http://localhost:3010/charts`

The `/gfx` page uses a transparent document background. In OBS, add it as a Browser Source and enable transparency support in the source settings if your OBS build exposes that option.

## Features

- Vertical bars, horizontal bars, line charts, donut share, stat cards, and text callouts.
- Additional chart modes include pie, area, concentric rings, Venn, bubble, scatter, sunburst, fan, windrose, tape, Gantt, tree map, grid, decision tree, radar, chord-style relationships, comparison, timeline, conveyor belt, list, and power-flow graphics.
- Live text, value, prefix, suffix, decimal, icon, color, palette, and template controls.
- Animation controls for duration, stagger, reset delay, easing, enter style, count-up values, path motion, wiggle, animated icons, and replay triggers. Graphics stay fully opaque by design; fades are best handled later in the editor.
- Manual out animation via the `Out` button, with optional auto-out timing when you want it.
- A path editor for drawing lines, dragging points, showing icons, and animating an arrow along the path.
- Animated icon options include water, fire, spinning wheel, spark/sparkle, power, and flow styles.
- A Surprise me button for fresh chart/template/palette/animation combinations.
- Quick random values, canvas size/safe-margin controls, and a one-click copy control for the OBS graphics URL.
- Favicon/app icon loaded from `public/graphics-icon.png`.
- A chart library page at `/charts` for browsing chart types and loading one into the controller.
- Save/load/export/import presets for repeatable chart settings and data.
- A Reset project button that clears saved project state and generated exports.
- PNG sequence export with transparent frames, continuous animation timing, recent export links, and a ZIP download.
- Single-frame transparent PNG export for static graphics.

## Animation Notes

In and out animations do not fade opacity. They move, draw, slide, wipe, scale, or spin while staying fully opaque, which makes them easier to composite and fade later in editing software.

The `Trigger` button resets the graphic to the first animation frame, waits for the configured reset delay, then plays. This avoids the first-frame skip that can happen when OBS/browser rendering and state updates land in the same moment.

Out animations are manual by default. Press `Out` to play the selected out animation. Turn on `Auto out` only when you want the controller to trigger out automatically after the configured delay.

Animated icons are selected from each data row's `Icon` dropdown or from the path `Icon` dropdown. The `Animated Icons` section can apply one icon to every row and controls whether icon motion is enabled.

## Docker Compose

`docker-compose.yml` is the portable setup for cloned installs. It builds locally, stores project data and exports in named Docker volumes, and live-mounts `src` and `public` so small UI edits do not need another image build.

Manual compose commands:

```bash
docker compose up -d --build
docker compose logs -f
docker compose down
```

## Portainer

For Portainer, use `portainer-stack.yml`. If Portainer cannot build from a Git checkout or host path, build the image once on the Docker host, then deploy the stack with the already-built local image.

Set these stack environment variables when needed:

```text
APP_PORT=3010
IMAGE_NAME=kairix-graphics-builder:local
CONTAINER_NAME=kairix-graphics-builder
PROJECT_DIR=/absolute/path/to/Kairix-Graphics-Builder
```

The stack is:

```yaml
services:
  kairix-graphics-builder:
    image: ${IMAGE_NAME:-kairix-graphics-builder:local}
    pull_policy: never
    container_name: ${CONTAINER_NAME:-kairix-graphics-builder}
    restart: unless-stopped
    ports:
      - "${APP_PORT:-3010}:3010"
    environment:
      PORT: "3010"
      DATA_DIR: /app/data
      EXPORT_DIR: /app/exports
      CHROMIUM_PATH: /usr/bin/chromium
    volumes:
      - ${PROJECT_DIR:-/home/mainuser/kairix-graphics-builder}/src:/app/src:ro
      - ${PROJECT_DIR:-/home/mainuser/kairix-graphics-builder}/public:/app/public:ro
      - kairix-graphics-builder-data:/app/data
      - kairix-graphics-builder-exports:/app/exports

volumes:
  kairix-graphics-builder-data:
  kairix-graphics-builder-exports:
```

After changing `src/server.js`, restart from Portainer or run:

```bash
bash scripts/restart-app.sh
```

If the Dockerfile or dependencies change, rebuild the image:

```bash
bash scripts/rebuild-image.sh
```

If you want to bypass Portainer for a quick full update, this builds the image and recreates the container with the same live mounts and volumes:

```bash
bash scripts/update-container.sh
```

After restart or redeploy, check `http://localhost:3010/api/version`, adjusting the port if you changed `APP_PORT`.

The app serves exported PNG frames back through the controller, so named volumes are fine. If you prefer direct file access on the Docker host, replace the exports volume with a bind mount such as `/your/host/exports:/app/exports`.

## Sharing With Git

Recommended first-time Git setup after creating an empty repository on GitHub, GitLab, or another Git host:

```bash
git init
git add .
git commit -m "Initial Kairix Graphics Builder release"
git branch -M main
git remote add origin <your-repo-url>
git push -u origin main
```

After that, the repeatable update flow is:

```bash
bash scripts/git-save.sh "Describe what changed"
```

On another device or server, pull and restart/rebuild with:

```bash
bash scripts/update.sh
```

Do not commit `.env`, `data/`, `exports/`, or `node_modules/`; `.gitignore` already excludes them.

## Local Development

```bash
npm install
npm start
```

PNG export needs Chromium. The Docker image installs it automatically. For local export without Docker, install Chromium and set `CHROMIUM_PATH` to the executable path before starting the app.
