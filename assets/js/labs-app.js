const hostingOptions = {
  static: {
    label: 'Static',
    description: 'Runs on static hosting such as GitHub Pages, or locally. Browser API requirements still apply.'
  },
  'local-server': {
    label: 'Local server',
    description: 'Requires the Playground Docker container or local Node server.'
  }
}

function hostingBadge(value) {
  const option = hostingOptions[value]
  if (!option) throw new Error('unknown_hosting_requirement')
  const badge = document.createElement('span')
  badge.className = 'badge badge--hosting'
  badge.dataset.hosting = value
  badge.textContent = option.label
  badge.title = option.description
  return badge
}

const rootUrl = new URL('../../', import.meta.url)
const setupUrl = 'https://github.com/ptklabs/ptk-playground#run-the-complete-local-demo-with-docker'

function node(tag, text, className) {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  if (className) element.className = className
  return element
}

function link(label, href, secondary = false) {
  const anchor = node('a', label, secondary ? 'button button--secondary' : 'button')
  anchor.href = href
  return anchor
}

function localRuntime() {
  const { hostname, port } = window.location
  return ['localhost', '127.0.0.1', '::1'].includes(hostname) && ['3080', '3443'].includes(port)
}

function targetUrl(target, hosting) {
  if (hosting === 'local-server' && !localRuntime()) return null
  if (!target?.route?.startsWith('./')) return null
  if (target.runtime?.kind !== 'route-aware-server') return new URL(target.route.slice(2), rootUrl).href
  if (!localRuntime()) return null
  const { protocol, port } = target.runtime
  const pathname = new URL(target.route.slice(2), rootUrl).pathname
  return new URL(pathname + new URL(target.route.slice(2), rootUrl).search, `${protocol}://${window.location.hostname}:${port}`).href
}

function renderIndex(tracks, byId) {
  const container = document.querySelector('[data-lab-track-index]')
  if (!container) return
  const cards = tracks.map((track) => {
    const card = node('article', undefined, 'entry-card')
    card.dataset.labTrackId = track.id
    card.append(node('h2', track.title))
    card.append(node('p', track.summary))
    card.append(node('p', track.challengeIds.length + ' distinct scenarios'))
    const hosting = node('div', undefined, 'badge-row')
    for (const value of Object.keys(hostingOptions)) {
      const count = track.challengeIds.filter(id => byId.get(id).hosting === value).length
      if (!count) continue
      const badge = hostingBadge(value)
      badge.textContent += ' · ' + count
      hosting.append(badge)
    }
    card.append(hosting)
    card.append(link(`All ${track.title} labs`, new URL(`labs/${track.id}/`, rootUrl).href))
    return card
  })
  container.replaceChildren(...cards)
}

function detailLine(label, value) {
  const paragraph = node('p')
  paragraph.append(node('strong', `${label}: `), document.createTextNode(value))
  return paragraph
}

function renderCategory(tracks, byId, guideOverlay, missions) {
  const container = document.querySelector('[data-lab-track-cases]')
  if (!container) return
  const track = tracks.find((entry) => entry.id === container.dataset.labTrackCases)
  if (!track) throw new Error('unknown_lab_track')
  const byGuide = new Map(guideOverlay.guides.map((guide) => [guide.challengeId, guide]))
  const byMission = new Map(missions.map((mission) => [mission.id, mission]))
  const groups = guideOverlay.groups.filter((group) => group.trackId === track.id)
  const groupCards = new Map(groups.map((group) => [group.id, []]))
  for (const id of track.challengeIds) {
    const challenge = byId.get(id)
    const guide = byGuide.get(id)
    const mission = byMission.get(challenge.provenance?.missionId || id)
    if (!guide || !mission) throw new Error(`missing_lab_guide_${id}`)
    const card = node('article', undefined, 'entry-card')
    card.dataset.challengeId = id
    const fixtureLabel = {
      'verified-exploit': 'Browser-tested exploit contrast',
      'verified-observation': 'Browser-tested observation',
      unverified: 'Fixture not independently verified'
    }[guide.fixtureKind]
    if (!fixtureLabel) throw new Error(`invalid_fixture_kind_${id}`)
    const fixtureBadge = node('span', fixtureLabel + ' · PTK evidence is build-specific', 'badge badge--mixed')
    fixtureBadge.dataset.fixtureStatus = guide.fixtureKind
    card.append(fixtureBadge)
    card.append(node('h3', challenge.title))
    card.append(node('code', id))
    card.append(node('p', challenge.summary))
    card.append(node('p', challenge.engines.join(' / ')))
    const hosting = node('div', undefined, 'badge-row')
    hosting.append(hostingBadge(challenge.hosting))
    card.append(hosting)
    if (guide.prerequisite) card.append(detailLine('Prerequisite', guide.prerequisite))
    const details = node('details')
    details.append(node('summary', 'Exercise and evidence'))
    details.append(detailLine('Objective', mission.story || challenge.summary))
    if (guide.baseline) details.append(detailLine('Normal baseline', guide.baseline))
    const steps = node('ol')
    for (const objective of mission.objectives || []) {
      steps.append(node('li', objective.instructions?.[0] || objective.summary || objective.title))
    }
    if (steps.children.length) {
      details.append(node('p', 'Steps'))
      details.append(steps)
    }
    details.append(detailLine('Vulnerable outcome', challenge.targets.review.visibleBehavior))
    details.append(detailLine('Repaired control', challenge.targets.repaired.visibleBehavior))
    if (guide.reset) details.append(detailLine('Reset', guide.reset))
    details.append(detailLine('Fixture evidence', guide.fixtureTest))
    details.append(node('p', 'This fixture status is not a PTK-native finding claim.'))
    card.append(details)
    const actions = node('div', undefined, 'challenge-card__actions card-actions')
    if (challenge.guidance?.route) actions.append(link('Open exercise', new URL(challenge.guidance.route.slice(2), rootUrl).href))
    const review = targetUrl(challenge.targets.review, challenge.hosting)
    const repaired = targetUrl(challenge.targets.repaired, challenge.hosting)
    if (review) actions.append(link('Vulnerable target', review, true))
    if (repaired) actions.append(link('Repaired control', repaired, true))
    if (!review || !repaired) actions.append(link('Set up local runtime', setupUrl, true))
    card.append(actions)
    const cards = groupCards.get(guide.groupIds[track.id])
    if (!cards) throw new Error(`invalid_lab_group_${id}`)
    cards.push(card)
  }
  const sections = groups.map((group) => {
    const section = node('section')
    const heading = node('h2', group.title)
    heading.id = `lab-group-${group.id}`
    section.setAttribute('aria-labelledby', heading.id)
    const grid = node('div', undefined, 'entry-grid')
    grid.append(...groupCards.get(group.id))
    section.append(heading, grid)
    return section
  })
  container.replaceChildren(...sections)
}

async function load(url, schema) {
  const response = await fetch(new URL(url, rootUrl), { credentials: 'omit', cache: 'no-store' })
  if (!response.ok) throw new Error(`lab_catalog_http_${response.status}`)
  const value = await response.json()
  if (value?.schema !== schema) throw new Error('invalid_lab_catalog')
  return value
}

function setupSupportWidgetSender() {
  const sender = document.querySelector('[data-support-sender]')
  if (!sender) return
  const status = sender.querySelector('[data-support-sender-status]')
  const sourceLink = sender.querySelector('[data-support-sender-link]')
  const openButtons = sender.querySelectorAll('[data-support-open]')
  const sendButton = sender.querySelector('[data-support-send]')
  const localPage = ['http:', 'https:'].includes(window.location.protocol)
    && ['localhost', '127.0.0.1'].includes(window.location.hostname)
  if (!localPage) {
    status.textContent = 'Use the local Node or Docker runtime for this sender. Remote static hosting does not create a local widget or send messages.'
    return
  }
  if (window.location.hostname !== '127.0.0.1') {
    const source = new URL(window.location.href)
    source.hostname = '127.0.0.1'
    sourceLink.href = source.href
    sourceLink.hidden = false
    status.textContent = 'Open this sender on 127.0.0.1 using the link above, then open the widget on localhost.'
    return
  }
  const message = '<strong data-support-proof="true">Support request received</strong>'
  let targetWindow = null
  let targetUrl = null
  let targetVariant = null
  status.textContent = `Sender origin: ${window.location.origin}. Open a widget, wait for it to load, then send the prepared message.`
  for (const button of openButtons) {
    button.disabled = false
    button.addEventListener('click', () => {
      const variant = button.dataset.supportOpen
      if (!['vulnerable', 'fixed'].includes(variant)) return
      const destination = new URL(`targets/support-widget/${variant}/`, rootUrl)
      destination.hostname = 'localhost'
      targetWindow = window.open(destination.href, `ptk-support-widget-${variant}`)
      targetUrl = destination
      targetVariant = variant
      sendButton.disabled = !targetWindow || targetWindow.closed
      status.textContent = sendButton.disabled
        ? 'The widget window did not open. Allow this local popup, then try again.'
        : `Opened the ${variant === 'fixed' ? 'repaired' : 'vulnerable'} widget at ${destination.origin}. Wait for it to load, start PTK there, then return here to send.`
    })
  }
  sendButton.addEventListener('click', () => {
    if (!targetWindow || targetWindow.closed || !targetUrl) {
      sendButton.disabled = true
      status.textContent = 'Open a widget before sending the prepared message.'
      return
    }
    targetWindow.postMessage(message, targetUrl.origin)
    status.textContent = `Sent one prepared message to the ${targetVariant === 'fixed' ? 'repaired' : 'vulnerable'} widget at ${targetUrl.origin}. Inspect the widget and PTK result; sending alone does not establish a finding.`
  })
}

async function main() {
  const isCategory = Boolean(document.querySelector('[data-lab-track-cases]'))
  const [overlay, catalog, guides, missions] = await Promise.all([
    load('catalog/lab-tracks.json', 'owasp-ptk-playground-lab-tracks/v1'),
    load('catalog/challenges.json', 'owasp-ptk-playground-challenges/v1'),
    isCategory ? load('catalog/lab-guides.json', 'owasp-ptk-playground-lab-guides/v1') : null,
    isCategory ? load('catalog/missions.json', 'owasp-browser-security-missions/v1') : null
  ])
  if (!catalog.challenges.every(challenge => hostingOptions[challenge.hosting])) throw new Error('invalid_challenge_hosting')
  const byId = new Map(catalog.challenges.map((challenge) => [challenge.id, challenge]))
  for (const track of overlay.tracks) {
    if (!track.challengeIds.every((id) => byId.has(id))) throw new Error('stale_lab_track')
  }
  renderIndex(overlay.tracks, byId)
  if (isCategory) renderCategory(overlay.tracks, byId, guides, missions.missions)

  // Related mission cards are authored in the category HTML rather than the track.
  // Resolve their existing guide links against the same canonical hosting metadata.
  const byGuide = new Map(catalog.challenges.filter(challenge => challenge.guidance?.route).map(challenge => [
    new URL(challenge.guidance.route.slice(2), rootUrl).href, challenge
  ]))
  for (const card of document.querySelectorAll('.entry-card:not([data-challenge-id]):not([data-lab-track-id])')) {
    if (card.closest('[data-lab-fallback]')) continue
    const challenge = [...card.querySelectorAll('a[href]')].map(link => byGuide.get(link.href)).find(Boolean)
    if (!challenge) continue
    card.dataset.relatedChallengeId = challenge.id
    const badges = node('div', undefined, 'badge-row')
    badges.append(hostingBadge(challenge.hosting))
    card.insertBefore(badges, card.lastElementChild)
  }
  for (const fallback of document.querySelectorAll('[data-lab-fallback]')) fallback.hidden = true
  document.documentElement.dataset.labStatus = 'ready'
}

setupSupportWidgetSender()
if (document.querySelector('[data-lab-track-index], [data-lab-track-cases]')) {
  main().catch(() => {
    const status = document.querySelector('[data-lab-status]')
    if (status) status.textContent = 'Catalogue unavailable. Static guide links remain available.'
    document.documentElement.dataset.labStatus = 'fallback'
  })
}
