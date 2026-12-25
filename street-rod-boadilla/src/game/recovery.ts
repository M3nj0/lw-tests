export const protectionSeconds = 1.5

const blinkStarts = [.2, .6, 1, 1.4]
const blinkLength = .1

export function recoveryVisible(remaining: number) {
  const elapsed = protectionSeconds - remaining + 1e-9
  return remaining <= 0 || !blinkStarts.some(start => elapsed >= start && elapsed < start + blinkLength)
}
