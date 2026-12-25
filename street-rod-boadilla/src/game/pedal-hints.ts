// The key that selects a track has already gone down when show() runs.
export function pedalHints(root: HTMLElement, keys: EventTarget, signal: AbortSignal) {
  const hints = root.ownerDocument.createElement('div')
  hints.className = 'srb-pedals'
  hints.hidden = true
  hints.innerHTML = `
    <svg viewBox="0 0 338 100" role="img" aria-label="Hold the left mouse button for the clutch. Press W to accelerate.">
      <defs>
        <linearGradient id="pedal-steel" x2="1" y2=".38">
          <stop stop-color="#f8ffff"/><stop offset=".27" stop-color="#97afbf"/>
          <stop offset=".6" stop-color="#deeaf3"/><stop offset="1" stop-color="#758b9b"/>
        </linearGradient>
        <linearGradient id="pedal-panel" x2=".2" y2="1">
          <stop stop-color="#192d3e" stop-opacity=".91"/><stop offset="1" stop-color="#07111bf7"/>
        </linearGradient>
        <linearGradient id="pedal-mouse" x2="1" y2=".16">
          <stop stop-color="#4f6472"/><stop offset=".55" stop-color="#273745"/><stop offset="1" stop-color="#13202d"/>
        </linearGradient>
        <g id="pedal-pair">
          <path d="M12 9H161L151 91H2Z" fill="url(#pedal-panel)" stroke="#bce9ff45"/>
          <path d="M12 9H69M112 91H151" stroke="currentColor" stroke-width="2.5"/>
          <path d="M73 53H93" stroke="currentColor" stroke-dasharray="3 3" opacity=".8"/>
          <path class="srb-pulse" d="M73 53H93" stroke="currentColor" stroke-width="2"/>
        </g>
      </defs>
      <g class="srb-clutch">
        <use href="#pedal-pair"/>
        <g class="srb-pedal-arm">
          <path d="M51 18L44 58" stroke="#07111b" stroke-width="12"/>
          <path d="M51 18L44 58" stroke="#8297a4" stroke-width="7"/>
          <path d="M49 18L42 54" stroke="#d3e0e6" stroke-width="2"/>
          <rect x="22" y="40" width="46" height="37" rx="8" fill="#030b14"/>
          <rect x="22" y="37" width="46" height="36" rx="7" fill="url(#pedal-steel)" stroke="#edfcff"/>
          <path d="M29 45H61M29 52H61M29 59H61M29 66H61" stroke="#172633" stroke-width="4" stroke-linecap="round"/>
          <path class="srb-contact" d="M25 71H65" stroke="currentColor" stroke-width="3"/>
        </g>
        <g transform="translate(101 24)">
          <rect width="37" height="56" rx="18" fill="#030b14"/>
          <rect width="37" height="52" rx="18" fill="url(#pedal-mouse)" stroke="#e8f4ff" stroke-width="2"/>
          <path class="srb-mouse-left" d="M1 22V18A17 17 0 0 1 17 1V22Z" fill="currentColor"/>
          <path d="M18.5 0V22M0 22H37" stroke="#07121e" stroke-width="2"/>
          <rect x="15.3" y="7" width="6.4" height="12" rx="3" fill="#edf6fa" stroke="#07121e" stroke-width="1.8"/>
          <path class="srb-contact" d="M-5 5L-10 2M0 0L-3 -6M7 -4L6 -10" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>
        </g>
      </g>
      <g class="srb-accelerator" transform="translate(174 0)">
        <use href="#pedal-pair"/>
        <g class="srb-pedal-arm">
          <g transform="skewX(-7) translate(7 0)">
            <path d="M47 16V35" stroke="#99aab3" stroke-width="7"/>
            <rect x="34" y="26" width="27" height="56" rx="6" fill="#030b14"/>
            <rect x="34" y="23" width="27" height="55" rx="6" fill="url(#pedal-steel)" stroke="#ecfbff"/>
            <path d="M41 30V71M47.5 30V71M54 30V71" stroke="#162631" stroke-width="3.6" stroke-linecap="round"/>
            <path class="srb-contact" d="M37 76H58" stroke="currentColor" stroke-width="3"/>
          </g>
        </g>
        <rect x="98" y="33" width="44" height="43" rx="7" fill="#07111b" stroke="#a2bac5" stroke-width="1.5"/>
        <g class="srb-key">
          <rect x="98" y="27" width="44" height="42" rx="7" fill="#15242f" stroke="currentColor" stroke-width="2"/>
          <rect class="srb-key-face" x="101" y="30" width="38" height="36" rx="4" fill="currentColor"/>
          <text x="120" y="57" text-anchor="middle" font-family="Bahnschrift, system-ui, sans-serif" font-weight="850" font-size="25">W</text>
        </g>
      </g>
    </svg>`
  root.append(hints)

  let positioned = false, pressed = false
  keys.addEventListener('keydown', event => {
    if (hints.hidden || (event as KeyboardEvent).repeat) return
    pressed = true
    if (positioned) hints.hidden = true
  }, { signal })
  return {
    show() {
      positioned = pressed = false
      hints.hidden = false
    },
    ready() {
      positioned = true
      if (pressed) hints.hidden = true
    },
    hide() { hints.hidden = true },
  }
}
