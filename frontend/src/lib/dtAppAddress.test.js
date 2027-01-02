import { describe, expect, it } from 'vitest'
import { addressOf, resolveAddress } from './dtAppAddress'

const open = (url) => {
  const [path, query = ''] = url.split('?')
  return resolveAddress(path === '/health-check' ? 'hc' : 'dt', new URLSearchParams(query))
}

describe('the addresses of the Drive test app', () => {
  it.each([
    ['/health-check', { tab: 'assign', view: '' }],
    ['/health-check?tab=assign&view=paste', { tab: 'assign', view: 'paste' }],
    ['/drive-test?tab=assign&view=history', { tab: 'assign', view: 'history' }],
    ['/health-check?tab=checks', { tab: 'checks', view: 'decide' }],
    ['/health-check?tab=assign&view=history&late=1', { tab: 'assign', view: 'history', late: true }],
    ['/health-check?tab=checks&batch=12', { tab: 'checks', batch: 12 }],
    ['/health-check?tab=checks&view=teams', { tab: 'checks', view: 'teams' }],
    ['/drive-test?tab=repeat', { tab: 'repeat', view: '' }],
    ['/drive-test?tab=tests&q=TEH01', { tab: 'tests', view: 'review', find: 'TEH01' }],
    ['/drive-test?tab=history', { tab: 'history', view: 'sites' }],
  ])('%s opens as it is', (url, wanted) => {
    const { address, redirect } = open(url)
    expect(redirect).toBeNull()
    expect(address).toMatchObject(wanted)
  })

  it.each([
    ['/health-check?tab=pool', '/health-check?tab=assign'],
    ['/health-check?tab=basket', '/health-check?tab=assign'],
    ['/health-check?tab=running', '/health-check?tab=assign&view=history'],
    ['/health-check?tab=checks&view=open', '/health-check?tab=assign&view=history'],
    ['/drive-test?tab=assign&view=move', '/drive-test?tab=assign&view=history'],
    ['/health-check?tab=review', '/health-check?tab=checks'],
    ['/health-check?tab=results&batch=7', '/health-check?tab=checks&batch=7'],
    ['/health-check?tab=results&assignment=7', '/health-check?tab=checks&batch=7'],
    ['/health-check?tab=checks&filter=to_decide', '/health-check?tab=checks'],
    ['/health-check?tab=checks&filter=overdue', '/health-check?tab=assign&view=history&late=1'],
    ['/health-check?tab=checks&filter=completed', '/health-check?tab=checks&view=done'],
    ['/health-check?tab=remediation', '/health-check?tab=checks&view=teams'],
    ['/health-check?tab=reroutes', '/health-check?tab=checks&view=yours'],
    ['/health-check?tab=history', '/health-check?tab=checks&view=done'],
    ['/drive-test?tab=history&view=checks', '/health-check?tab=checks&view=done'],
    ['/health-check?tab=dt-assign', '/drive-test?tab=assign'],
    ['/health-check?tab=dt-review', '/drive-test?tab=tests'],
    ['/drive-test?tab=assignment', '/drive-test?tab=assign'],
    ['/drive-test?tab=assign&status=late&q=TEH', '/drive-test?tab=assign&late=1&q=TEH'],
    ['/drive-test?tab=in-progress', '/drive-test?tab=assign&view=history'],
    ['/drive-test?tab=sent-back', '/drive-test?tab=assign&view=history'],
    ['/drive-test?tab=review', '/drive-test?tab=tests'],
    ['/drive-test?tab=done', '/drive-test?tab=tests&view=history'],
    ['/drive-test?tab=tests&view=reviewed', '/drive-test?tab=tests&view=history'],
    ['/drive-test?tab=history&view=tests', '/drive-test?tab=tests&view=history'],
    ['/drive-test?tab=history&view=recent', '/drive-test?tab=history&view=mine'],
    ['/drive-test?tab=nonsense', '/drive-test?tab=assign'],
  ])('%s lands on %s, which stays', (old, now) => {
    expect(open(old).redirect).toBe(now)
    expect(open(now).redirect).toBeNull()
  })

  it('leaves the default view out', () => {
    expect(addressOf({ path: 'dt', tab: 'tests', view: 'review' })).toBe('/drive-test?tab=tests')
  })
})
