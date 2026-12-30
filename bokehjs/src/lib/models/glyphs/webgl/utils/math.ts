// Greatest Common Divisor of 2+ integers using Euclid's algorithm.
const {abs} = Math

function gcd2(a: number, b: number): number {
  a = abs(a)
  b = abs(b)

  if (a == 0) {
    return b
  }
  if (b == 0) {
    return a
  }

  while (b != 0) {
    const remainder = a % b
    a = b
    b = remainder
  }

  return a
}

export function gcd(values: number[]): number {
  let ret = 0

  for (let i = 0, n = values.length; i < n; i++) {
    ret = gcd2(ret, values[i])
  }

  return ret
}

// From regl
export function is_pow_2(v: number): boolean {
  return (v & (v - 1)) == 0 && v != 0
}
