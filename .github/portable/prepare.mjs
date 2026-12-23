import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'

export function prepare(tag, sha) {
  const read = p => readFileSync(p, 'utf8').replaceAll('\r\n','\n')
  const pending = new Map()
  const change = (p, before, after) => {
    const s = pending.get(p) ?? read(p)
    assert.equal(s.split(before).length, 2, 'Revisar adaptação para esta versão em ' + p)
    pending.set(p, s.replace(before, () => after))
  }
  const pkg = JSON.parse(read('package.json'))
  assert.equal('v'+pkg.version, tag)
  assert.equal(pkg.name, 'orca')
  assert.ok(pkg.devDependencies['electron-updater'] && !pkg.dependencies?.['electron-updater'])
  assert.match(sha,/^[a-f0-9]{40}$/)
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha)

  // Preserve lockfile and type imports. No updater implementation enters the bundle.
  const dir = 'src/main/updater/'
  const lifecycle = dir + 'lifecycle/'
  const loader = dir + 'electron-updater-loader.ts'
  const msg = 'Portable build. Download the next ZIP from GitHub Actions and update manually.'
  change(loader, "import type { autoUpdater as electronUpdaterAutoUpdater }",
    "import { EventEmitter } from 'node:events'\nimport type { autoUpdater as electronUpdaterAutoUpdater }")
  change(loader, "  // Loading validates app.getVersion(); defer until packaged-update guards pass.\n  return (require('electron-updater') as { autoUpdater: ElectronAutoUpdater }).autoUpdater",
    [
      "  const manual = () => { throw new Error('" + msg + "') }",
      "  return Object.assign(new EventEmitter(), {",
      "    setFeedURL: () => {},",
      "    checkForUpdates: async () => manual(),",
      "    downloadUpdate: async () => manual(),",
      "    quitAndInstall: manual",
      "  }) as unknown as ElectronAutoUpdater"
    ].join('\n'))
  change('config/build-plugins/bundled-main-dependencies.ts', "  'electron-updater',\n", '')
  change(lifecycle + 'updater-setup.ts',
    'this.getAutomaticUpdateMode = opts?.getAutomaticUpdateMode ?? null',
    "this.getAutomaticUpdateMode = () => 'off'")
  change(lifecycle + 'updater-menu-checks.ts',
    "    if (options?.localBuild) {",
    "    if (process.platform === 'win32') {\n" +
    "      this.sendStatus({ state: 'error', userInitiated: true, retryable: false, message: '" + msg + "' })\n" +
    "      return\n    }\n    if (options?.localBuild) {")
  change(lifecycle + 'updater-remote-status.ts',
    '  protected getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {',
    "  protected getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {\n" +
    "    if (process.platform === 'win32') {\n" +
    "      return { installMode: this.updateInstallMode, automatic: false, reason: 'updater-unavailable', manualOnly: true }\n    }")
  const bridge = dir + 'windows-bridge-onehop/startup.ts'
  // A version bridge is specific to a previously installed NSIS package.
  if (existsSync(bridge)) {
    change(bridge, "automaticUpdateMode: resolveAutomaticUpdateMode(settings),","automaticUpdateMode: 'off',")
  }

  const marker = 'plugins: [createSucraseUnusedTransformersPlugin()],'
  const guard = [
    "plugins: [createSucraseUnusedTransformersPlugin(), {",
    "      name: 'portable-no-updater',",
    "      generateBundle(_options, output) {",
    "        let examined = 0",
    "        for (const item of Object.values(output)) {",
    "          if (item.type !== 'chunk') continue",
    "          for (const id of [...Object.keys(item.modules), ...item.imports, ...item.dynamicImports]) {",
    "            examined++",
    "            const path = id.replaceAll('\\\\', '/')",
    "            if (/(^|\\/)electron-updater($|[\\/?])/.test(path)) throw Error('Unexpected updater module: ' + id)",
    "          }",
    "        }",
    "        if (!examined) throw Error('No modules for the portable verification')",
    "        portableReport('portable-modules.json', JSON.stringify({ examined, tag: '" + tag + "' }))",
    "      }",
    "    }],"
  ].join('\n')
  change('electron.vite.config.ts', marker, guard)
  pending.set('electron.vite.config.ts',"import { writeFileSync as portableReport } from 'node:fs'\n" + pending.get('electron.vite.config.ts'))
  // The directory package must have no publish target or installer feed.
  const config = 'config/electron-builder.config.cjs'
  assert.ok(read(config).includes('module.exports = {'))
  pending.set(config, read(config) + '\nmodule.exports.publish = null\n')
  for (const [file, content] of pending) writeFileSync(file,content)
  console.log('Portable Windows x64', tag, sha, Array.from(pending.keys()))
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  prepare(process.env.ORCA_TAG,process.env.ORCA_SHA)
