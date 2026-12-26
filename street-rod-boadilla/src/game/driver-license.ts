import { clipText } from './player.ts'

const portrait = `
  <svg class="srb-license-photo" viewBox="0 0 180 206" role="img" aria-label="Smiling driver in a coral helmet making a victory sign">
    <defs>
      <linearGradient id="license-sky" x2=".3" y2="1">
        <stop stop-color="#35babc"/><stop offset="1" stop-color="#adf5d5"/>
      </linearGradient>
      <linearGradient id="license-shell" x2=".5" y2="1">
        <stop stop-color="#ffab70"/><stop offset=".48" stop-color="#ff6652"/><stop offset="1" stop-color="#d94246"/>
      </linearGradient>
      <path id="license-glint" d="M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10Z"/>
      <g id="license-eye">
        <ellipse rx="7.5" ry="11" fill="#332231"/>
        <path d="M-5 5Q0 8 5 5Q0 13-5 5" fill="#af6041"/>
        <circle cx="-2" cy="-4" r="2.7" fill="white"/>
        <circle cx="3" cy="2" r="1.3" fill="white"/>
      </g>
    </defs>
    <path d="M0 0H180V206H0Z" fill="url(#license-sky)"/>
    <path fill="#fff" opacity=".16" d="M0 63 63 0H99L0 99ZM0 110 110 0H120L0 120ZM180 25V55L29 206H0Z"/>
    <g fill="#fffbd6">
      <use href="#license-glint" x="21" y="46"/><use href="#license-glint" x="153" y="32"/>
      <use href="#license-glint" transform="translate(165 52) scale(.5)"/>
      <use href="#license-glint" transform="translate(15 145) scale(.75)"/>
    </g>
    <g stroke="#192e3d" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round">
      <path fill="#fe6749" d="M24 211Q32 162 67 161H108Q146 163 156 211Z"/>
      <path fill="#fff1cd" d="M45 209 54 164 72 165 62 209ZM117 209 108 165 124 162 135 209Z"/>
      <path stroke-width="2.6" d="M89 172V207M30 187 49 180M29 193 48 186" fill="none"/>
      <path fill="#226175" d="M56 157 61 174Q88 192 115 174L121 157Z"/>
      <g transform="rotate(-5 87 98)">
        <path fill="url(#license-shell)" d="M21 98C13-13 166-8 156 98L152 130Q145 166 89 170Q33 167 24 131Z"/>
        <path fill="#fff5ce" stroke="none" d="M77 21Q91 18 105 22Q95 37 97 64L66 68Q66 39 77 21Z"/>
        <path fill="#1e5361" stroke="none" d="M85 20H94Q85 38 86 65H77Q77 38 85 20Z"/>
        <path fill="none" stroke="#fff9dc" stroke-width="5" d="M43 49Q51 38 63 33M37 58 38 56"/>
        <path fill="#294556" d="M25 92Q24 62 50 59Q89 52 127 59Q154 63 152 94L145 124Q137 152 89 155Q41 153 32 125Z"/>
        <path fill="#ffce99" d="M36 104Q32 71 64 68H115Q145 70 141 104L137 123Q132 148 89 148Q46 148 40 122Z"/>
        <path fill="#ffaf7c" stroke="none" d="M39 106 39 82 75 68 135 75 138 104Q126 98 116 86Q104 96 87 96L90 89Q71 99 57 94L60 87Z"/>
        <path fill="#693b34" stroke-width="3" d="M36 105Q29 68 59 65Q88 58 120 65Q149 69 141 104Q130 100 117 81Q109 91 89 91L95 81Q79 94 58 90L65 80Q49 86 36 105Z"/>
        <path fill="none" stroke-width="3" stroke="#ab6150" d="M51 76 58 72M67 71 73 70"/>
        <g stroke="none">
          <ellipse cx="54" cy="124" rx="10" ry="5.2" fill="#ff8f7e"/>
          <ellipse cx="124" cy="124" rx="10" ry="5.2" fill="#ff8f7e"/>
          <use href="#license-eye" x="66" y="111"/><use href="#license-eye" x="112" y="111"/>
        </g>
        <path d="M80 125Q89 129 98 125C98 139 80 139 80 125Z" fill="#ff7576" stroke-width="2.5"/>
        <path d="M87 119Q89 117 91 119" stroke="#d57b5c" stroke-width="2.2" fill="none"/>
        <path fill="#fff1cf" stroke-width="3" d="M26 114Q39 151 89 151Q139 151 151 114L150 136Q141 168 89 171Q37 168 27 136Z"/>
        <path d="M76 160H81M87 160H92M98 160H103" stroke-width="3"/>
        <rect x="17" y="84" width="17" height="39" rx="8" fill="#ff784c"/>
        <circle cx="25" cy="99" r="3" fill="#ffdaa3" stroke-width="2"/>
        <rect x="144" y="84" width="16" height="38" rx="8" fill="#ff784c"/>
        <circle cx="152" cy="99" r="3" fill="#ffdaa3" stroke-width="2"/>
      </g>
      <g transform="rotate(10 146 160)" stroke-width="3">
        <path fill="#ff774c" d="M120 210 128 168 160 168 165 210Z"/>
        <path fill="#fff4d8" d="M129 174Q118 165 123 151Q124 143 132 144L126 126C124 119 133 116 136 123L144 141 150 120C152 113 162 115 160 123L156 145Q166 154 157 174Z"/>
        <path d="M132 144 141 145Q152 148 145 155Q141 157 133 154M124 159Q125 151 133 154L140 158Q147 164 140 167L133 164M146 153Q147 141 156 145" fill="none"/>
        <rect x="125" y="171" width="36" height="11" rx="4" fill="#46c7c3"/>
      </g>
    </g>
  </svg>`

export function showDriverLicense(root: HTMLElement, signal: AbortSignal, submit: (nickname: string, plate: string) => void): void {
  if (signal.aborted) return
  const dialog = root.ownerDocument.createElement('dialog')
  dialog.className = 'srb-license'
  dialog.lang = 'en'
  dialog.setAttribute('aria-labelledby', 'srb-license-title')
  dialog.innerHTML = `
    <header>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" stroke-width="6"/>
        <path fill="currentColor" fill-rule="evenodd" d="M5 26Q32 21 59 26V32Q37 34 36 58H28Q27 34 5 32ZM27 32a5 5 0 1 0 10 0 5 5 0 1 0-10 0Z"/>
      </svg>
      <h1 id="srb-license-title">Driver’s License</h1>
    </header>
    <form novalidate>
      <div class="srb-license-print">${portrait}</div>
      <label>
        <span>Nickname <small>1–16</small></span>
        <input name="nickname" required autofocus autocomplete="nickname" dir="auto" enterkeyhint="next" spellcheck="false" autocapitalize="off">
      </label>
      <label>
        <span>License plate <small>1–10</small></span>
        <input name="plate" required autocomplete="off" dir="auto" enterkeyhint="done" spellcheck="false" autocapitalize="off">
      </label>
      <button type="submit">Continue
        <svg viewBox="0 0 26 20" aria-hidden="true">
          <path d="M2 10H23M15 2 23 10 15 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </form>`

  const form = dialog.querySelector('form')!
  const nickname = dialog.querySelector<HTMLInputElement>('[name=nickname]')!
  const plate = dialog.querySelector<HTMLInputElement>('[name=plate]')!

  function bind(field: HTMLInputElement, limit: number, message: string) {
    // Let the IME finish before counting. HTML maxlength would split multi-code-point characters.
    function constrain() {
      const value = clipText(field.value, limit)
      if (value !== field.value) field.value = value
      field.setCustomValidity(value.trim() ? '' : message)
    }
    field.addEventListener('input', event => { if (!(event as InputEvent).isComposing) constrain() })
    field.addEventListener('compositionend', constrain)
    return () => {
      constrain()
      return field.reportValidity()
    }
  }

  const checkNickname = bind(nickname, 16, 'Enter a nickname.')
  const checkPlate = bind(plate, 10, 'Enter a license plate.')
  nickname.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    if (!event.repeat && checkNickname()) plate.focus()
  })
  // Keep the game shortcuts outside this dialog. The form handles Enter on the plate and button.
  for (const type of ['keydown', 'keyup', 'pointerdown']) dialog.addEventListener(type, event => event.stopPropagation())
  dialog.addEventListener('cancel', event => event.preventDefault())

  function close() {
    signal.removeEventListener('abort', close)
    dialog.close()
    dialog.remove()
  }
  signal.addEventListener('abort', close, { once: true })
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (!dialog.open || !checkNickname() || !checkPlate()) return
    close()
    submit(nickname.value, plate.value)
  })
  root.append(dialog)
  dialog.showModal()
  nickname.focus()
}
