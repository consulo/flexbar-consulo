// Renders resources/consulo.svg (Consulo's icon32.svg) to PNG and embeds it as the manifest icons.
// FlexDesigner accepts an MDI icon name or a base64 PNG for style.icon. Needs rsvg-convert.
import { execFileSync } from 'child_process'
import fs from 'fs'

const dir = 'flexbar.consulo.plugin'
execFileSync('rsvg-convert', ['-w', '96', '-h', '96', `${dir}/resources/consulo.svg`, '-o', `${dir}/resources/consulo.png`])
const icon = 'data:image/png;base64,' + fs.readFileSync(`${dir}/resources/consulo.png`).toString('base64')

const manifestPath = `${dir}/manifest.json`
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
manifest.keyLibrary.style.icon = icon
for (const child of manifest.keyLibrary.children) {
  child.style.icon = icon
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`embedded ${icon.length} chars`)
