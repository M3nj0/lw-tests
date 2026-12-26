import assert from 'node:assert/strict'
import test from 'node:test'
import { showDriverLicense } from '../src/game/driver-license.ts'

// Keep the modal, keyboard and form lifecycle observable without a browser.
function mount() {
  const lifecycle = new AbortController(), submitted = []
  let focused
  function field() {
    return Object.assign(new EventTarget(), {
      value: '', focus() { focused = this },
      setCustomValidity(message) { this.error = message },
      reportValidity() { if (this.error) this.focus(); return !this.error },
    })
  }
  const nickname = field(), plate = field(), form = new EventTarget()
  const dialog = Object.assign(new EventTarget(), {
    setAttribute() {},
    querySelector(selector) {
      return { form, '[name=nickname]': nickname, '[name=plate]': plate }[selector]
    },
    showModal() { this.open = true },
    close() { this.open = false },
    remove() { this.removed = true },
  })
  const root = {
    ownerDocument: { createElement: tag => { assert.equal(tag, 'dialog'); return dialog } },
    append(element) { assert.equal(element, dialog) },
  }
  showDriverLicense(root, lifecycle.signal, (...args) => submitted.push(args))
  const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }))
  return { dialog, nickname, plate, submit, submitted, lifecycle, focus: () => focused }
}

test('the license starts on Nickname, rejects blank fields and submits once', () => {
  const { dialog, nickname, plate, submit, submitted, focus } = mount()
  assert.ok(dialog.open)
  assert.equal(focus(), nickname)
  assert.equal(dialog.innerHTML.match(/<input\b/g).length, 2)
  assert.doesNotMatch(dialog.innerHTML, /maxlength/i)
  nickname.value = '  '
  assert.equal(submit(), false)
  assert.ok(nickname.error)
  nickname.value = 'Jo Jo'
  plate.value = '\u3000'
  submit()
  assert.equal(focus(), plate)
  assert.ok(plate.error)
  assert.deepEqual(submitted, [])
  plate.value = 'a 🏁 /<>&'
  submit()
  submit()
  assert.deepEqual(submitted, [['Jo Jo', 'a 🏁 /<>&']])
  assert.ok(dialog.removed && !dialog.open)
})

test('typing and submitting count whole graphemes, including composed input and pasted text', () => {
  const { nickname, plate, submit, submitted } = mount()
  const name = 'e\u0301'.repeat(16), number = '👩🏽‍🚀'.repeat(10)
  nickname.value = name + 'x'
  nickname.dispatchEvent(new Event('input'))
  assert.equal(nickname.value, name)
  plate.value = number + 'x'
  plate.dispatchEvent(Object.assign(new Event('input'), { isComposing: true }))
  assert.equal(plate.value, number + 'x')
  plate.dispatchEvent(new Event('compositionend'))
  assert.equal(plate.value, number)
  plate.value += 'y'
  submit()
  assert.deepEqual(submitted, [[name, number]])
})

test('Enter advances to the plate, Escape keeps the modal open and abort removes it', () => {
  const { nickname, plate, dialog, submitted, lifecycle, focus } = mount()
  nickname.value = 'Sol'
  const enter = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' })
  assert.equal(nickname.dispatchEvent(enter), false)
  assert.equal(focus(), plate)
  assert.equal(dialog.dispatchEvent(new Event('cancel', { cancelable: true })), false)
  assert.ok(dialog.open)
  lifecycle.abort()
  assert.ok(dialog.removed && !dialog.open)
  assert.deepEqual(submitted, [])
})
