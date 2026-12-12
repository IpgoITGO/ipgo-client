import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

const workflowUrl = (file) =>
  new URL(`../../.github/workflows/${file}`, import.meta.url)
const workflow = readFileSync(workflowUrl('ci.yml'), 'utf8')

test('CI는 dev PR·push에서만 실행하고 배포 경로를 두지 않는다', () => {
  assert.match(workflow, /^name: CI$/m)
  assert.match(
    workflow,
    /on:\s+push:\s+branches: \[dev\]\s+pull_request:\s+branches: \[dev\]\s+permissions:/,
  )
  assert.match(workflow, /permissions:\s+contents: read\s+concurrency:/)
  assert.doesNotMatch(
    workflow,
    /workflow_dispatch|environment:|vercel|secrets\.|actions: read/i,
  )
  for (const file of ['vercel-development.yml', 'vercel-production.yml']) {
    assert.equal(existsSync(workflowUrl(file)), false)
  }
})

test('앱 캐시는 npm ci와 lockfile 검증·설치 스크립트·감사를 생략하지 않는다', () => {
  const installs = [...workflow.matchAll(/run: (npm ci[^\n]*)/g)]
  assert.equal(installs.length, 1)
  const [, command] = installs[0]
  assert.match(command, /--prefer-offline/)
  assert.match(command, /--no-fund/)
  assert.doesNotMatch(command, /--(?:no-audit|ignore-scripts|offline\b)/)
  assert.match(
    workflow,
    /name: Run npm ci\s+run: npm ci --prefer-offline --no-fund/,
  )
})

test('CI 번들은 같은 job의 타입 검사 성공 뒤에만 실행하고 기본 빌드는 검사를 유지한다', () => {
  const pkg = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  )
  assert.match(pkg.scripts.build, /^tsc -b && vite build$/)
  assert.match(pkg.scripts['ci:check'], /(?:^| && )npm run typecheck(?: && |$)/)
  assert.equal(pkg.scripts['build:ci'], 'vite build')
  const install = workflow.indexOf('run: npm ci ')
  const check = workflow.indexOf('run: npm run ci:check')
  const build = workflow.indexOf('run: npm run build:ci')
  assert.ok(install > 0 && install < check && check < build)
  assert.doesNotMatch(workflow, /continue-on-error:|always\(\)|\bif:/)
})
