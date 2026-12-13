// Packs flexbar.consulo.plugin/ into <uuid>.flexplugin, the archive FlexDesigner installs.
// Same as `flexcli plugin pack` (@eniac/flexcli src/commands/pack.js), which does not run on Node 22
// (`import ... assert { type: 'json' }`): the required directories, the manifest schema check and a zip of the
// plugin directory contents without logs/.
import Ajv from 'ajv'
import archiver from 'archiver'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)

const pluginDir = path.resolve(process.argv[2] ?? 'flexbar.consulo.plugin')

const requiredDirs = ['backend', 'resources', 'ui']
const missingDirs = requiredDirs.filter((dir) => !fs.existsSync(path.join(pluginDir, dir)))
if (missingDirs.length > 0) {
  throw new Error(`Missing required directories: ${missingDirs.join(', ')}`)
}
if (!fs.existsSync(path.join(pluginDir, 'backend', 'plugin.cjs'))) {
  throw new Error('backend/plugin.cjs is missing - run `npm run build` first')
}

const schemaPath = require.resolve('@eniac/flexcli/src/assets/manifest_schema.json')
const validateManifest = new Ajv().compile(JSON.parse(fs.readFileSync(schemaPath, 'utf8')))
const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8'))
if (!validateManifest(manifest)) {
  throw new Error(`Invalid manifest.json: ${new Ajv().errorsText(validateManifest.errors)}`)
}

const zipFilePath = path.join(path.dirname(pluginDir), `${manifest.uuid}.flexplugin`)
const output = fs.createWriteStream(zipFilePath)
const archive = archiver('zip', { zlib: { level: 9 } })

output.on('close', () => console.log(`packed ${zipFilePath} (${archive.pointer()} bytes)`))
archive.on('error', (err) => {
  throw err
})

archive.pipe(output)
archive.directory(pluginDir, false, (file) => (file.name.startsWith('logs') ? false : file))
await archive.finalize()
