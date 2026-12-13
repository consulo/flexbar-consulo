# flexbar-consulo

FlexDesigner plugin (`flexbar.consulo`) for the ENIAC Flexbar that shows the actions of
[Consulo](https://consulo.io) - the IDE side is the [consulo-flexbar](https://github.com/consulo/consulo-flexbar) plugin.

## Install

1. Install the **Flexbar** plugin in Consulo (`consulo-flexbar`).
2. Download `flexbar.consulo.flexplugin` from the [releases](https://github.com/consulo/flexbar-consulo/releases)
   (or the artifact of a build) and import it in FlexDesigner: the "+" button of the key library
   ("Import page or plugin").
3. Switch the Flexbar to **USB mode CDC**: device settings - USB Mode - CDC (Faster), then let the bar restart.
   The "Consulo Touch Bar" page is a Direct Draw page, and FlexDesigner draws those only in CDC mode.
   On Linux the udev rule FlexDesigner suggests must cover the CDC device (`303a:82bf`, `ttyACM`).
4. Place a **Consulo Touch Bar** key on the bar, upload, and tap it to open the page.

## Keys

- **Consulo Touch Bar** - a Direct Draw page: Consulo draws the whole strip for the focused window (editor, dialogs,
  popups, menus, tool windows, the debugger), and taps go back to it. Needs CDC mode.
- **Consulo Slot** - a plain key showing one action; place several in a row. Works in HID mode too.

## How it talks to Consulo

The plugin runs a WebSocket server on `127.0.0.1:47320` (`CONSULO_FLEXBAR_PORT` to change; Consulo side:
`-Dconsulo.flexbar.port`). Every Consulo instance connects to it; the one with the focused window owns the bar.
The plugin log is `flexbar-consulo.log` in the system temp directory.

## Build

```
npm install
npm run build        # bundles src/plugin.js into flexbar.consulo.plugin/backend/plugin.cjs
npm run icon         # renders resources/consulo.svg into the manifest icons (needs rsvg-convert)
npm run plugin:pack  # flexbar.consulo.flexplugin, same archive as `flexcli plugin pack`
npm run plugin:link  # links the plugin into a running FlexDesigner
```

Releases are made by the manual **Release** workflow (Actions - Release - Run workflow): it takes the version from
`package.json` (which must match `manifest.json`), tags `v<version>` and attaches the `.flexplugin` to a GitHub release.
Raise both versions before the next release.
