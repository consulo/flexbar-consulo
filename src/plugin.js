// Consulo plugin for FlexDesigner.
//
// Runs a WebSocket server on 127.0.0.1:47320 (override with CONSULO_FLEXBAR_PORT).
// Each Consulo IDE connects as a client and sends the actions of its focused window:
//   IDE -> bar: { type: 'layout', owner, items: [{ id, width, image /* png data url, 60px high */ }] }
//               { type: 'strip', image, regions: [{ id, x, width, image, pressed }] }   the whole page, see below
//   bar -> IDE: { type: 'hello', slots: [width...], strip: width }   (re)send the layout
//               { type: 'press', id }                                 a key was tapped
//
// Two ways to show the actions:
// - "Consulo Touch Bar" (directDraw page): the IDE renders the whole strip (strip = page width,
//   0 when no page is open) and the plugin draws it with plugin.directDraw; touches are mapped
//   to the regions by x. Direct Draw has no press feedback, so while a finger is on a button the
//   plugin draws that region's "pressed" image over it (directDraw offsetX) and restores it after.
// - "Consulo Slot" keys placed by the user: item N is drawn into slot N with plugin.draw.
// Dynamic keys (plugin.dynamickey.*) are not used: on firmware 2.2.5 a single dynamickey.add
// locks up the device display.

const fs = require('fs')
const os = require('os')
const path = require('path')
const { plugin, logger: sdkLogger } = require('@eniac/flexdesigner')
const { WebSocketServer } = require('ws')

// FlexDesigner does not show plugin output anywhere on linux - mirror it to a file
const LOG_FILE = path.join(os.tmpdir(), 'flexbar-consulo.log')
const logger = Object.fromEntries(['debug', 'info', 'warn', 'error'].map((level) => [level, (text) => {
  sdkLogger[level](text)
  fs.appendFile(LOG_FILE, `${new Date().toISOString()} ${level} ${text}\n`, () => {})
}]))

const PORT = Number(process.env.CONSULO_FLEXBAR_PORT ?? 47320)
const SLOT_CID = 'flexbar.consulo.slot'
const PAGE_CID = 'flexbar.consulo.page'
// width of the Flexbar screen; a directDraw page covers all of it
const STRIP_WIDTH = 2170
// the tap that opens the page is also reported as a touch on it - ignore touches right after opening
const OPEN_TOUCH_GUARD_MS = 500

/** placed slots: uid -> { serialNumber, key, shownImage } */
const slots = new Map()

/** the IDE that sent the latest layout owns the bar */
let activeClient = null
let layoutItems = []

/** open directDraw pages: serialNumber -> { key, shownImage, openedAt } */
const pages = new Map()
/** latest strip from the IDE: { image, regions } */
let strip = null
/** region under the finger: serialNumber -> region id */
const touchDown = new Map()

// FlexDesigner sends plugin.alive only when keys appear on the bar, so a restarted plugin (an update) would not know
// the keys that are already shown and the bar would stay frozen. Remember them; a key that is gone fails with
// "Plugin key is not alive" and is dropped then.
const KEYS_FILE = path.join(os.tmpdir(), 'flexbar-consulo-keys.json')

function saveKeys() {
  const state = {
    slots: [...slots.values()].map((slot) => ({ serialNumber: slot.serialNumber, key: slot.key })),
    pages: [...pages].map(([serialNumber, page]) => ({ serialNumber, key: page.key }))
  }
  fs.writeFile(KEYS_FILE, JSON.stringify(state), () => {})
}

function loadKeys() {
  try {
    const state = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'))
    for (const { serialNumber, key } of state.slots ?? []) {
      slots.set(key.uid, { serialNumber, key, shownImage: null })
    }
    for (const { serialNumber, key } of state.pages ?? []) {
      pages.set(serialNumber, { key, shownImage: null, openedAt: 0 })
    }
    logger.info(`resumed ${slots.size} slots, ${pages.size} pages`)
  }
  catch (e) {
    // no keys from an earlier run
  }
}

loadKeys()

const server = new WebSocketServer({ host: '127.0.0.1', port: PORT })
server.on('listening', () => logger.info(`Consulo bridge listening on ${PORT}`))
server.on('error', (e) => logger.error(`Consulo bridge failed: ${e.message}`))
server.on('connection', (socket) => {
  logger.info('Consulo IDE connected')
  socket.on('message', (raw) => {
    let message
    try {
      message = JSON.parse(raw.toString())
    }
    catch (e) {
      logger.warn(`bad message: ${e.message}`)
      return
    }

    logger.debug(`received ${message.type} (${raw.length} bytes)`)
    if (message.type === 'layout' && Array.isArray(message.items)) {
      activeClient = socket
      layoutItems = message.items
      scheduleRender()
    }
    else if (message.type === 'strip' && typeof message.image === 'string' && Array.isArray(message.regions)) {
      activeClient = socket
      strip = { image: message.image, regions: message.regions }
      saveStrip(message.image)
      scheduleRender()
    }
  })
  socket.on('close', () => {
    logger.info('Consulo IDE disconnected')
    if (activeClient === socket) {
      activeClient = null
      layoutItems = []
      strip = null
      scheduleRender()
    }
  })
  send(socket, hello())
})

// the device screenshot cannot see a directDraw page - keep a copy of what is drawn on it
const STRIP_FILE = path.join(os.tmpdir(), 'flexbar-consulo-strip.png')

function saveStrip(dataUrl) {
  const base64 = dataUrl.substring(dataUrl.indexOf(',') + 1)
  fs.writeFile(STRIP_FILE, Buffer.from(base64, 'base64'), () => {})
}

function send(socket, message) {
  if (socket && socket.readyState === socket.OPEN) {
    logger.debug(`sent ${JSON.stringify(message)}`)
    socket.send(JSON.stringify(message))
  }
}

function orderedSlots() {
  return [...slots.values()].sort((a, b) => Number(a.key.uid) - Number(b.key.uid))
}

function hello() {
  return {
    type: 'hello',
    slots: orderedSlots().map((slot) => slot.key.width ?? slot.key.style?.width ?? 160),
    strip: pages.size > 0 ? STRIP_WIDTH : 0
  }
}

function broadcastHello() {
  for (const client of server.clients) {
    send(client, hello())
  }
}

plugin.on('plugin.alive', (payload) => {
  // the payload lists every visible key of this plugin; uids are renumbered when keys are removed,
  // so rebuild the device's slots instead of merging
  for (const [uid, slot] of slots) {
    if (slot.serialNumber === payload.serialNumber) {
      slots.delete(uid)
    }
  }
  pages.delete(payload.serialNumber)
  for (const key of payload.keys ?? []) {
    if (key.cid === SLOT_CID) {
      logger.debug(`slot ${key.uid}: width ${key.width}`)
      slots.set(key.uid, { serialNumber: payload.serialNumber, key, shownImage: null })
    }
    else if (key.cid === PAGE_CID) {
      logger.debug(`page ${key.uid}: ${JSON.stringify({ ...key, style: undefined })}`)
      pages.set(payload.serialNumber, { key, shownImage: null, openedAt: Date.now() })
    }
  }
  logger.info(`alive ${payload.serialNumber}: ${slots.size} slots, ${pages.size} pages`)
  saveKeys()
  broadcastHello()
  scheduleRender()
})

plugin.on('plugin.dead', (payload) => {
  for (const key of payload.keys ?? []) {
    slots.delete(key.uid)
    if (key.cid === PAGE_CID) {
      pages.delete(payload.serialNumber)
    }
  }
  saveKeys()
  broadcastHello()
})

plugin.on('device.status', () => {
  // a reconnected device shows the stored key images again
  for (const slot of slots.values()) {
    slot.shownImage = null
  }
  for (const page of pages.values()) {
    page.shownImage = null
  }
  scheduleRender()
})

// touches on a directDraw page: press on release over the region where the finger went down
plugin.on('device.touch', (payload) => {
  const page = pages.get(payload.serialNumber)
  if (!page || Date.now() - page.openedAt < OPEN_TOUCH_GUARD_MS) {
    touchDown.delete(payload.serialNumber)
    return
  }
  const region = strip?.regions.find((r) => payload.x >= r.x && payload.x < r.x + r.width)
  if (payload.state === 'down') {
    touchDown.set(payload.serialNumber, region?.id ?? null)
    if (region) {
      void drawRegion(payload.serialNumber, page, region, region.pressed)
    }
  }
  else if (payload.state === 'up' || payload.state === 'end') {
    const downId = touchDown.get(payload.serialNumber)
    touchDown.delete(payload.serialNumber)
    const downRegion = strip?.regions.find((r) => r.id === downId)
    if (downRegion) {
      void drawRegion(payload.serialNumber, page, downRegion, downRegion.image)
    }
    logger.debug(`touch ${payload.state} x=${payload.x} -> ${region?.id ?? 'none'} (down ${downId ?? 'none'})`)
    if (region && region.id === downId) {
      send(activeClient, { type: 'press', id: region.id })
    }
  }
})

plugin.on('plugin.data', (payload) => {
  const uid = payload.data?.key?.uid
  const index = orderedSlots().findIndex((slot) => slot.key.uid === uid)
  const item = index >= 0 ? layoutItems[index] : undefined
  logger.debug(`press slot ${uid} -> ${item?.id ?? 'empty'}`)
  if (item) {
    send(activeClient, { type: 'press', id: item.id })
  }
})

// one render pass at a time; the latest layout wins
let rendering = false
let renderPending = false

function scheduleRender() {
  renderPending = true
  if (!rendering) {
    void renderLoop()
  }
}

async function renderLoop() {
  rendering = true
  try {
    while (renderPending) {
      renderPending = false
      const items = layoutItems
      const ordered = orderedSlots()
      for (let i = 0; i < ordered.length; i++) {
        await renderSlot(ordered[i], items[i])
      }
      for (const [serialNumber, page] of pages) {
        await renderPage(serialNumber, page, strip?.image ?? null)
      }
    }
  }
  finally {
    rendering = false
  }
}

async function renderSlot(slot, item) {
  const image = item?.image ?? null
  if (image === slot.shownImage) {
    return
  }

  try {
    if (image) {
      await plugin.draw(slot.serialNumber, slot.key, 'base64', image)
    }
    else {
      // no action for this slot: show the key's own (empty) style
      await plugin.draw(slot.serialNumber, { ...slot.key, title: '' }, 'draw')
    }
    slot.shownImage = image
  }
  catch (e) {
    logger.error(`draw slot ${slot.key.uid} failed: ${e.message ?? e}`)
    if (isNotAlive(e)) {
      // the key left the bar (an uploaded profile without it) and no plugin.dead came
      slots.delete(slot.key.uid)
      saveKeys()
      broadcastHello()
    }
  }
}

async function drawRegion(serialNumber, page, region, image) {
  if (!image) {
    return
  }
  try {
    await plugin.directDraw(serialNumber, page.key, image, false, region.x)
  }
  catch (e) {
    logger.error(`directDraw region ${region.id} failed: ${e.message ?? e}`)
  }
}

async function renderPage(serialNumber, page, image) {
  if (!image || image === page.shownImage) {
    return
  }

  try {
    logger.debug(`directDraw on ${serialNumber}`)
    await plugin.directDraw(serialNumber, page.key, image, false, 0)
    page.shownImage = image
  }
  catch (e) {
    logger.error(`directDraw failed: ${e.message ?? e}`)
    if (isNotAlive(e) && pages.get(serialNumber) === page) {
      pages.delete(serialNumber)
      saveKeys()
      broadcastHello()
    }
  }
}

function isNotAlive(e) {
  return String(e?.message ?? e).includes('Plugin key is not alive')
}

plugin.start()
