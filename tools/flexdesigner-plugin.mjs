// Minimal replacement for `flexcli plugin link|unlink|restart|list`, which does not run on Node 22.
// usage: node flexdesigner-plugin.mjs link <pluginDir> <uuid> | unlink <uuid> | restart <uuid> | list
// FLEX_USER_DATA overrides the FlexDesigner user data dir (default ~/.config/FlexDesigner).
import fs from 'fs'
import os from 'os'
import path from 'path'

const [operation, a1, a2] = process.argv.slice(2)
const userData = process.env.FLEX_USER_DATA ?? path.join(os.homedir(), '.config', 'FlexDesigner')
const port = fs.readFileSync(path.join(userData, 'data', 'temp', 'plugin_port.txt'), 'utf8').trim()

const payload = { cmd: 'plugin', operation }
if (operation === 'link') {
  payload.path = path.resolve(a1)
  payload.uuid = a2
  payload.debug = false
}
else if (operation !== 'list') {
  payload.uuid = a1
}

const ws = new WebSocket(`ws://localhost:${port}`)
const uuid = Date.now().toString()
ws.onopen = () => ws.send(JSON.stringify({ type: 'plugin-command', payload, uuid }))
ws.onmessage = (e) => {
  const message = JSON.parse(e.data)
  if (message.uuid === uuid) {
    console.log(JSON.stringify(message, null, 1))
    process.exit(message.status === 'success' ? 0 : 1)
  }
}
ws.onerror = (e) => {
  console.error(`cannot reach FlexDesigner on ${port}: ${e.message ?? e}`)
  process.exit(1)
}
setTimeout(() => {
  console.error('timeout')
  process.exit(1)
}, 10000)
