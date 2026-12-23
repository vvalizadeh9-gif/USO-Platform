/** The shortest password UEP takes (backend app/core/passwords.py). */
export const MIN_PASSWORD = 12
const LENGTH = 14
// No letters or digits that look alike: it is read out loud.
const SETS = ['ABCDEFGHJKMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!#%*+?']

/** A password with every kind of character, in random order. */
export function newPassword() {
  const all = SETS.join('')
  const random = crypto.getRandomValues(new Uint32Array(LENGTH * 2))
  return Array.from({ length: LENGTH }, (_, i) => {
    const from = SETS[i] ?? all
    return [random[LENGTH + i], from[random[i] % from.length]]
  }).sort((a, b) => a[0] - b[0]).map(([, char]) => char).join('')
}

/** 0 to 5: long enough is 1, and one more for each kind of character. */
export const strengthOf = (v) => (v.length < MIN_PASSWORD ? 0 : 1 + [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((kind) => kind.test(v)).length)
