import { readdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
const html = read('dist/index.html', 'utf8')
const inline = html
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
    (_, name) => '<style>' + read('dist/' + name, 'utf8') + '</style>',
  )
  .replace(
    /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g,
    (_, name) =>
      '<script type="module">' + read('dist/' + name, 'utf8').replace(/^(Edge|Source): (\$\{\w+\}) $/gm, '$1: $2\\x20').replaceAll('</script>', '<\\/script>') + '</script>',
  )
if (!inline.includes('<style>') || !inline.includes('<script type="module">')) throw Error('Missing bundle')
const files: string[] = JSON.parse(read('modules.json', 'utf8'))
const packages = new Set(
  files.flatMap((file) => file.match(/^((?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1] ?? []),
)
for (const name of [
  '@fontsource/be-vietnam-pro',
  '@fontsource-variable/inter',
  '@fontsource-variable/plus-jakarta-sans',
  'tailwindcss',
])
  packages.add('../node_modules/' + name)
const notices = [read('../../NOTICE', 'utf8'), read('../../LICENSE', 'utf8')]
for (const folder of packages) {
  const license = readdirSync(folder).find((f) => /^licen[cs]e(?:\.(?:md|txt))?$/i.test(f))
  if (license) notices.push(folder.split('node_modules/').at(-1) + '\n' + read(folder + '/' + license, 'utf8'))
  else console.warn('Check license:', folder)
}
const escaped = notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
write(
  'dist/studio.html',
  inline.replace('</body>', () => '<template id="licenses"><pre>' + escaped + '</pre></template></body>'),
)
console.log(
  'Canvas .vue files in build:',
  files.filter((f) => f.includes('features/canvas/') && f.endsWith('.vue')).length,
)
console.log(
  'Canvas .ts files in build:',
  files.filter((f) => f.includes('features/canvas/') && f.endsWith('.ts')).length,
)
