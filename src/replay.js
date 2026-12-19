import { createElement, Play, Pause } from 'lucide'

export function replayControls(onSeek, onExit) {
  const el = (id) => document.getElementById(id)
  const range = el('scrubber'),
    play = el('play'),
    chart = el('chart'),
    plot = el('plot')
  const toggle = el('past').parentElement
  let position = null,
    playing = false,
    raf = 0,
    last = 0,
    wet = [],
    zone
  // The transparent replay slider covers all 24 historical bars. Hit-test
  // the same columns in both modes without moving the slider on hover.
  function highlight(bar) {
    const previous = chart.querySelector('.inspected')
    if (previous === bar) return
    previous?.classList.remove('inspected')
    bar?.classList.add('inspected')
  }
  function inspect(e) {
    const { left, width } = chart.getBoundingClientRect()
    const index = Math.floor(((e.clientX - left) / width) * 24)
    highlight(chart.children[Math.max(0, Math.min(23, index))])
  }
  function selectedHour() {
    return chart.children[Math.max(0, Math.ceil(Number(range.value)) - 1)]
  }
  plot.onpointermove = plot.onpointerdown = inspect
  plot.onpointerleave = (e) => {
    if (e.pointerType !== 'touch') highlight(null)
  }
  plot.onpointercancel = () => highlight(null)
  plot.onfocusout = (e) => {
    if (!plot.contains(e.relatedTarget)) highlight(null)
  }
  plot.onfocusin = (e) => {
    if (e.target.matches(':focus-visible'))
      highlight(e.target === range ? selectedHour() : e.target)
  }
  function pause() {
    cancelAnimationFrame(raf)
    playing = false
    play.replaceChildren(createElement(Play))
    play.setAttribute(
      'aria-label',
      position === null || position === 24
        ? 'Play past 24 hours'
        : 'Resume snowfall replay',
    )
    play.title = play.getAttribute('aria-label')
  }
  function exit() {
    if (position === null) return
    position = null
    pause()
    range.value = 24
    plot.classList.remove('active')
    range.setAttribute('aria-valuetext', 'Past 24 hours. Drag to replay.')
    el('chartTitle').textContent = 'Hourly snowfall'
    el('done').hidden = true
    toggle.hidden = false
    onExit()
  }
  function seek(hour) {
    const entering = position === null
    position = Math.max(0, Math.min(24, hour))
    if (entering) {
      plot.classList.add('active')
      el('done').hidden = false
      toggle.hidden = true
    }
    range.value = position
    plot.style.setProperty('--progress', (position / 24) * 100 + '%')
    const { start, tz } = onSeek(position, entering)
    if (zone?.resolvedOptions().timeZone !== tz)
      zone = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    const label = zone.format((start + Math.round(position * 60) * 60) * 1000)
    el('chartTitle').textContent = label
    const bar = selectedHour()
    range.setAttribute(
      'aria-valuetext',
      label + ' · ' + el('hourTotal').textContent + ' this hour',
    )
    if (range.matches(':focus-visible')) highlight(bar)
  }
  function tick(t) {
    if (!playing) return
    const duration = wet[Math.floor(position)] ? 1100 : 240
    const step = Math.min(180, t - last) / duration
    if (t - last >= 32) {
      last = t
      seek(Math.min(Math.floor(position) + 1, position + step))
    }
    if (position >= 24) pause()
    else raf = requestAnimationFrame(tick)
  }
  play.onclick = () => {
    if (playing) return pause()
    if (position === null || position >= 24) seek(0)
    playing = true
    play.replaceChildren(createElement(Pause))
    play.title = 'Pause replay'
    play.setAttribute('aria-label', play.title)
    last = performance.now()
    raf = requestAnimationFrame(tick)
  }
  el('done').onclick = exit
  range.oninput = () => {
    seek(Number(range.value))
    pause()
  }
  range.onpointerdown = () => {
    pause()
    if (position === null && Number(range.value) === 24) seek(24)
  }
  range.onkeydown = (e) => {
    const arrow = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[
      e.key
    ]
    if (arrow) {
      e.preventDefault()
      pause()
      seek(Math.round(position ?? 24) + arrow)
    } else if (e.key === ' ') {
      e.preventDefault()
      play.click()
    }
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) exit()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  return {
    exit,
    pause,
    get position() {
      return position
    },
    configure(rows, forecast) {
      wet = rows[0].past.map((_, i) => rows.some((r) => r.past[i].value > 0))
      play.disabled = range.disabled = false
      play.hidden = range.hidden = forecast
      plot.classList.toggle('historical', !forecast)
      if (position === null)
        range.setAttribute('aria-valuetext', 'Past 24 hours. Drag to replay.')
    },
  }
}
