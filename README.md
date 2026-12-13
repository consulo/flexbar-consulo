# flexbar-consulo

FlexDesigner plugin (`flexbar.consulo`) for the ENIAC Flexbar that shows the actions of
[Consulo](https://consulo.io) - the IDE side is the [consulo-flexbar](https://github.com/consulo/consulo-flexbar) plugin.

- **Consulo Touch Bar** - a Direct Draw page: Consulo draws the whole strip, taps go back to it. Needs the Flexbar in
  USB CDC mode.
- **Consulo Slot** - a plain key; place several of them, each shows one action.

The plugin runs a WebSocket server on `127.0.0.1:47320` (`CONSULO_FLEXBAR_PORT` to change) that Consulo connects to.

```
npm install
npm run build        # bundles src/plugin.js into flexbar.consulo.plugin/backend/plugin.cjs
npm run icon         # renders the Consulo icon into the manifest
npm run plugin:link  # links the plugin into a running FlexDesigner
```
