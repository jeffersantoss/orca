import {appendFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

const upstream = 'stablyai/orca'
const stable = /^v\d+\.\d+\.\d+$/
const commit = /^[0-9a-f]{40}$/
const since = Date.parse('2026-12-23T11:59:45Z')
const day = 86_400_000

export async function plan({get, repo, tag = '', now = Date.now()}) {
  if (!/^jeffersantoss\/orca$/i.test(repo)) throw Error('Repositório inesperado.')
  if (tag && !stable.test(tag)) throw Error('Informe uma tag estável vX.Y.Z.')
  const origin = 'repos/' + upstream
  const start = Math.max(since, now - 45 * day)
  const releases = new Map()
  function add(r) {
    if (r.draft || r.prerelease || !stable.test(r.tag_name) || !r.published_at) return
    if (!tag && !(Date.parse(r.published_at) >= start)) return
    if (!r.assets?.some(a => a.name === 'orca-windows-setup.exe' && a.state === 'uploaded')) return
    releases.set(r.tag_name, r)
  }
  if (tag) {
    add(await get(origin + '/releases/tags/' + tag))
    if (!releases.has(tag)) throw Error('A tag precisa ter uma release estável publicada para Windows x64.')
  } else {
    // A lista inclui releases móveis e prévias. Não usar somente /latest.
    for (let page = 1; page <= 15; ++page) {
      const rows = await get(origin + '/releases?per_page=100&page=' + page)
      for (const r of rows) add(r)
      if (rows.length < 100 || rows.every(r => Date.parse(r.created_at) < start - 7 * day)) break
      if (page === 15) throw Error('Listagem de releases excedeu o limite de paginação.')
    }
  }
  const done = new Set()
  if (!tag) {
    for (let page = 1; page <= 60; ++page) {
      const data = await get('repos/' + repo + '/actions/artifacts?per_page=100&page=' + page)
      for (const item of data.artifacts) {
        if (!item.expired && item.size_in_bytes > 0) done.add(item.name)
      }
      if (data.artifacts.length < 100 || page * 100 >= data.total_count) break
    }
  }
  const jobs = []
  const sorted = Array.from(releases.values()).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))
  for (const r of sorted) {
    const name = 'Orca-' + r.tag_name + '-windows-x64-portable.zip'
    if (done.has(name)) continue
    const ref = await get(origin + '/git/ref/tags/' + r.tag_name)
    let obj = ref.object
    for (let i=0; i<5 && obj.type==='tag'; i++) {
      if (!commit.test(obj.sha)) throw Error('Objeto Git inválido.')
      obj = (await get(origin + '/git/tags/' + obj.sha)).object
    }
    if (obj.type !== 'commit' || !commit.test(obj.sha)) throw Error('Tag sem commit verificável.')
    jobs.push({tag:r.tag_name, sha:obj.sha, name})
    if (jobs.length === 8) break
  }
  return jobs
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const get = async path => {
    const response = await fetch('https://api.github.com/' + path, {
      headers: {Authorization:'Bearer ' + process.env.GH_TOKEN, Accept:'application/vnd.github+json'},
      signal: AbortSignal.timeout(45000)
    })
    if (!response.ok) throw Error('GitHub ' + response.status + ' em ' + path)
    return response.json()
  }
  const jobs = await plan({get,repo:process.env.GITHUB_REPOSITORY,tag:process.env.RELEASE_TAG || ''})
  const result = JSON.stringify({include:jobs})
  console.log(result)
  appendFileSync(process.env.GITHUB_OUTPUT, 'matrix=' + result + '\ncount=' + jobs.length + '\n')
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, jobs.length
    ? jobs.map(j => '- ' + j.tag + ' · ' + j.sha).join('\n') + '\n'
    : 'Nenhuma versão estável pendente para Windows x64.\n')
}
