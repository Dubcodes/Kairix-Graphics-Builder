# Kairix Graphics Builder

Kairix Graphics Builder is a Docker-ready web app for designing animated transparent charts, stats, callouts, paths, and on-screen video graphics for editing, YouTube, and livestream workflows.

## Quick Start For Portainer

The easiest install path is Portainer with the prebuilt GitHub Container Registry image.

1. In Portainer, create a new stack.
2. Choose Git repository.
3. Use this repository URL:

```text
https://github.com/Dubcodes/Kairix-Graphics-Builder.git
```

4. Use the `main` branch.
5. Set the compose path to:

```text
portainer-stack.yml
```

6. Add this environment variable if you want to change the host port:

```text
APP_PORT=3010
```

7. Deploy the stack, then open:

```text
http://YOUR-SERVER-IP:3010/controller
```

The Portainer stack pulls:

```text
ghcr.io/dubcodes/kairix-graphics-builder:latest
```

Every push to `main` builds and publishes a fresh image through GitHub Actions.

## Quick Start For Local Docker

For a cloned development install on any machine with Docker:

```bash
git clone https://github.com/Dubcodes/Kairix-Graphics-Builder.git Kairix-Graphics-Builder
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

`docker-compose.yml` is the portable setup for cloned development installs. It builds locally, stores project data and exports in named Docker volumes, and live-mounts `src` and `public` so small UI edits do not need another image build.

Manual compose commands:

```bash
docker compose up -d --build
docker compose logs -f
docker compose down
```

## Portainer

For Portainer, use `portainer-stack.yml`. It does not build from local source files. It pulls the published image from GitHub Container Registry, which makes installs and updates much cleaner.

Set this stack environment variable when needed:

```text
APP_PORT=3010
```

The stack is:

```yaml
services:
  kairix-graphics-builder:
    image: ghcr.io/dubcodes/kairix-graphics-builder:latest
    pull_policy: always
    container_name: kairix-graphics-builder
    restart: unless-stopped
    ports:
      - "${APP_PORT:-3010}:3010"
    environment:
      PORT: "3010"
      DATA_DIR: /app/data
      EXPORT_DIR: /app/exports
      CHROMIUM_PATH: /usr/bin/chromium
    volumes:
      - kairix-graphics-builder-data:/app/data
      - kairix-graphics-builder-exports:/app/exports

volumes:
  kairix-graphics-builder-data:
  kairix-graphics-builder-exports:
```

After a new commit reaches `main`, wait for the GitHub Action named `Build and publish Docker image` to finish. Then redeploy the Portainer stack so it pulls `latest` again.

After redeploy, check `http://localhost:3010/api/version`, adjusting the host or port if needed.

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

For Portainer installs, update by pushing to GitHub, waiting for the image publish action, then redeploying the Portainer Git-backed stack.

Do not commit `.env`, `data/`, `exports/`, or `node_modules/`; `.gitignore` already excludes them.

## Local Development

```bash
npm install
npm start
```

PNG export needs Chromium. The Docker image installs it automatically. For local export without Docker, install Chromium and set `CHROMIUM_PATH` to the executable path before starting the app.
