import {existsSync,readFileSync,readdirSync,writeFileSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const rejectPath = /(^|\/)(electron-updater(?:@[^/]*)?|orca-updater|app-update\.ya?ml|dev-app-update\.ya?ml|latest\.ya?ml|Uninstall Orca\.exe)(\/|$)/i
const importPattern = /(?:\b(?:require(?:\.resolve)?|import)\s*\(\s*|\bfrom\s+|\bimport\s*)['"]electron-updater(?:['"]|\/)/

function inspect(name, data) {
  assert.doesNotMatch(name, rejectPath)
  if (/\.([mc]?js)$/i.test(name)) assert.doesNotMatch(data().toString(), importPattern, 'Import de atualização em ' + name)
  if (/(^|\/)package\.json$/i.test(name)) {
    const pkg = JSON.parse(data().toString('utf8').replace(/^\uFEFF/,''))
    assert.notEqual(pkg.name,'electron-updater',name)
    for (const key of ['dependencies','optionalDependencies','devDependencies']) {
      assert.ok(!pkg[key]?.['electron-updater'],'Dependência de atualização em ' + name)
    }
  }
}

function asar(file, tag) {
  const data = readFileSync(file)
  const start = 8 + data.readUInt32LE(4)
  const size = data.readUInt32LE(12)
  assert.ok(size > 0 && start >= 16 + size && start <= data.length)
  const index = JSON.parse(data.subarray(16,16+size).toString())
  let main = false, manifest = false, count = 0
  function visit(files, prefix = '') {
    for (const [part,entry] of Object.entries(files)) {
      const name = prefix+part
      assert.doesNotMatch(name,rejectPath)
      if (entry.files) {visit(entry.files,name+'/');continue}
      if (name === 'out/main/index.js') main = true
      if (entry.link) {assert.doesNotMatch(entry.link,rejectPath);continue}
      if (entry.unpacked) {
        if (name==='out/main/index.js') assert.ok(existsSync(join(file+'.unpacked',name)),name)
        continue
      }
      const offset = start + Number(entry.offset)
      const end = offset + entry.size
      assert.ok(Number.isSafeInteger(offset) && offset>=start && end<=data.length && end>=offset, name)
      const read = () => data.subarray(offset,end)
      inspect(name,read)
      if (name==='package.json') {
        const p = JSON.parse(read().toString())
        assert.equal('v'+p.version,tag)
        assert.equal(p.name,'orca')
        manifest = true
      }
      count++
    }
  }
  visit(index.files)
  assert.ok(main && manifest,'O ASAR não contém os pontos de entrada esperados')
  return count
}

export function verify(root,tag,sha) {
  const report = JSON.parse(readFileSync('portable-modules.json','utf8'))
  assert.equal(report.tag,tag)
  assert.ok(Number.isInteger(report.examined) && report.examined>0)
  const exe = readFileSync(join(root,'Orca.exe'))
  assert.equal(exe.subarray(0,2).toString(),'MZ')
  const pe = exe.readUInt32LE(0x3c)
  assert.equal(exe.readUInt32LE(pe),0x4550)
  assert.equal(exe.readUInt16LE(pe+4),0x8664,'Esperado PE x64')
  function walk(dir, prefix='') {
    for (const item of readdirSync(dir,{withFileTypes:true})) {
      const path = join(dir,item.name)
      const name = prefix+item.name
      assert.doesNotMatch(name,rejectPath)
      if (item.isSymbolicLink()) throw Error('Link externo não portátil em '+name)
      if (item.isDirectory()) walk(path,name+'/')
      else inspect(name,()=>readFileSync(path))
    }
  }
  walk(root)
  const count = asar(join(root,'resources/app.asar'),tag)
  copyFileSync('LICENSE',join(root,'LICENSE-Orca.txt'))
  const meta = {project:'stablyai/orca',tag,commit:sha,arch:'win32-x64',unofficial:true,
    updater:'manual',modulesExamined: report.examined,filesInAsar:count,
    exeSha256:createHash('sha256').update(exe).digest('hex'),
    run: process.env.GITHUB_RUN_ID || 'local'}
  writeFileSync(join(root,'portable-build.json'),JSON.stringify(meta,null,2)+'\n')
  writeFileSync(join(root,'LEIA-ME.txt'), [
    'Orca '+tag+' | Windows x64 | Compilação independente',
    'Extraia toda a pasta para uma nova pasta local e execute Orca.exe.',
    'Para atualizar, feche o aplicativo e extraia outro pacote completo em uma nova pasta.',
    'Confira as restrições de uso com sua organização. A assinatura oficial não acompanha este build.',
    'Preferências, caches e dados pessoais podem permanecer no perfil do Windows.',
    'Fonte https://github.com/stablyai/orca/tree/'+sha,
    'Licença em LICENSE-Orca.txt. Dados da compilação em portable-build.json.'
  ].join('\r\n')+'\r\n')
  console.log(meta)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  verify('dist/win-unpacked',process.env.ORCA_TAG,process.env.ORCA_SHA)
