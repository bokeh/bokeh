import type {Equatable, Comparator} from "./eq"
import {equals} from "./eq"
import type {Arrayable, ArrayableNew} from "../types"
import {assert, AssertionError} from "./assert"
import {has_refs} from "core/util/refs"
import {logger} from "core/logging"
import {isNumber} from "core/util/types"

const {ceil, imul, min} = Math

export class BitSet implements Equatable {
  readonly [Symbol.toStringTag] = "BitSet"

  static readonly [has_refs] = false

  private static readonly _word_length = 32

  private readonly _array: Uint32Array
  private readonly _nwords: number

  constructor(readonly size: number, init: Uint32Array | 1 | 0 = 0) {
    this._nwords = ceil(size/BitSet._word_length)
    if (isNumber(init)) {
      this._array = new Uint32Array(this._nwords)
      if (init == 1) {
        this._array.fill(0xffffffff)
        this._count = size
      } else {
        this._count = 0
      }
    } else {
      assert(init.length == this._nwords, "Initializer size mismatch")
      this._array = init
    }
  }

  clone(): BitSet {
    return new BitSet(this.size, new Uint32Array(this._array))
  }

  [equals](that: this, cmp: Comparator): boolean {
    if (!cmp.eq(this.size, that.size)) {
      return false
    }
    const {_nwords} = this
    const trailing = this.size % BitSet._word_length
    const n = trailing == 0 ? _nwords : _nwords - 1
    for (let i = 0; i < n; i++) {
      if (this._array[i] != that._array[i]) {
        return false
      }
    }
    if (trailing == 0) {
      return true
    } else {
      const msb = 1 << (trailing - 1)
      const mask = (msb - 1)^msb
      return (this._array[n] & mask) == (that._array[n] & mask)
    }
  }

  static all_set(size: number): BitSet {
    return new BitSet(size, 1)
  }

  static all_unset(size: number): BitSet {
    return new BitSet(size, 0)
  }

  static from_indices(size: number, indices: Iterable<number>): BitSet {
    const bits = new BitSet(size)
    for (const i of indices) {
      bits.set(i)
    }
    return bits
  }

  static from_indices_array(size: number, indices_array: Arrayable<number>): BitSet {
    const bits = new BitSet(size)
    const n = indices_array.length
    for (let i = 0; i < n; i++) {
      bits.set(indices_array[i])
    }
    return bits
  }

  static from_booleans(size: number, booleans: Iterable<boolean>): BitSet {
    const bits = new BitSet(size)
    let i = 0
    for (const boolean of booleans) {
      if (i == size) {
        break
      }
      if (boolean) {
        bits.set(i)
      }
      i += 1
    }
    return bits
  }

  get_unchecked(k: number): boolean {
    const i = k >>> 5  // Math.floor(k/32)
    const j = k & 0x1f // k % 32
    return ((this._array[i] >> j) & 0b1) == 0b1
  }

  set_unchecked(k: number, v: boolean = true): void {
    this._count = null
    const i = k >>> 5  // Math.floor(k/32)
    const j = k & 0x1f // k % 32
    if (v) {
      this._array[i] |= 0b1 << j
    } else {
      this._array[i] &= ~(0b1 << j)
    }
  }

  get(k: number): boolean {
    const {size} = this
    if (0 <= k && k < size) {
      return this.get_unchecked(k)
    } else if (-size <= k && k <= -1) {
      return this.get_unchecked(size + k)
    } else {
      return false
    }
  }

  set(k: number, v: boolean = true): void {
    const {size} = this
    if (0 <= k && k < size) {
      this.set_unchecked(k, v)
    } else if (-size <= k && k <= -1) {
      this.set_unchecked(size + k, v)
    } else {
      logger.warn(`out of bounds access: index=${k >= 0 ? k : size + k} >= size=${size}`)
    }
  }

  unset(k: number): void {
    this.set(k, false)
  }

  *[Symbol.iterator](): Iterator<number> {
    yield* this.ones()
  }

  private _count: number | null = null
  get count(): number {
    let count = this._count
    if (count == null) {
      this._count = count = this._get_count()
    }
    return count
  }

  private _popcount(x: number): number {
    // SWAR algorithm, see https://www.playingwithpointers.com/blog/swar.html
    x = x - ((x >>> 1) & 0x55555555)
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
    x = (x + (x >>> 4)) & 0x0f0f0f0f
    return imul(x, 0x01010101) >>> 24
  }

  protected _get_count(): number {
    const {_array, _nwords, size} = this
    const trailing = size % BitSet._word_length
    const full = trailing == 0 ? _nwords : _nwords - 1

    let c = 0
    for (let i = 0; i < full; i++) {
      c += this._popcount(_array[i])
    }

    if (trailing != 0) {
      // trailing is strictly 1..31 here, so the shift won't overflow 32 bits
      const mask = (1 << trailing) - 1
      c += this._popcount(_array[full] & mask)
    }

    return c
  }

  ones(): Int32Array {
    const {count, size} = this
    const indices = new Int32Array(count)
    if (count == 0) {
      return indices
    }
    if (count == size) {
      for (let i = 0; i < size; i++) {
        indices[i] = i
      }
      return indices
    }
    let index = 0
    const {_array, _nwords} = this
    for (let k = 0, i = 0; i < _nwords; i++) {
      const word = _array[i]
      if (word == 0) {
        k += BitSet._word_length
        continue
      }
      if (word == 0xffffffff) {
        const end = min(k + BitSet._word_length, size)
        for (; k < end; k++) {
          indices[index++] = k
        }
        continue
      }
      for (let j = 0; j < BitSet._word_length && k < size; j++, k++) {
        if (((word >>> j) & 0b1) == 0b1) {
          indices[index++] = k
        }
      }
    }
    return indices
  }

  zeros(): Int32Array {
    const {count, size} = this
    const n_zeros = size - count
    const indices = new Int32Array(n_zeros)
    if (n_zeros == 0) {
      return indices
    }
    if (n_zeros == size) {
      for (let i = 0; i < size; i++) {
        indices[i] = i
      }
      return indices
    }
    let index = 0
    const {_array, _nwords} = this
    for (let k = 0, i = 0; i < _nwords; i++) {
      const word = _array[i]
      if (word == 0xffffffff) {
        k += BitSet._word_length
        continue
      }
      if (word == 0) {
        const end = min(k + BitSet._word_length, size)
        for (; k < end; k++) {
          indices[index++] = k
        }
        continue
      }
      for (let j = 0; j < BitSet._word_length && k < size; j++, k++) {
        if (((word >>> j) & 0b1) == 0b0) {
          indices[index++] = k
        }
      }
    }
    return indices
  }

  private _check_size(other: BitSet): void {
    if (this.size != other.size) {
      throw new AssertionError(`Size mismatch (${this.size} != ${other.size})`)
    }
  }

  invert(): void {
    this._count = null
    for (let i = 0; i < this._nwords; i++) {
      this._array[i] = ~this._array[i] >>> 0
    }
  }

  add(other: BitSet): void {
    this._check_size(other)
    this._count = null
    for (let i = 0; i < this._nwords; i++) {
      this._array[i] |= other._array[i]
    }
  }

  intersect(other: BitSet): void {
    this._check_size(other)
    this._count = null
    for (let i = 0; i < this._nwords; i++) {
      this._array[i] &= other._array[i]
    }
  }

  subtract(other: BitSet): void {
    this._check_size(other)
    this._count = null
    for (let i = 0; i < this._nwords; i++) {
      const a = this._array[i]
      const b = other._array[i]
      this._array[i] = (a ^ b) & a
    }
  }

  symmetric_subtract(other: BitSet): void {
    this._check_size(other)
    this._count = null
    for (let i = 0; i < this._nwords; i++) {
      this._array[i] ^= other._array[i]
    }
  }

  inversion(): BitSet {
    const result = this.clone()
    result.invert()
    return result
  }

  union(other: BitSet): BitSet {
    const result = this.clone()
    result.add(other)
    return result
  }

  intersection(other: BitSet): BitSet {
    const result = this.clone()
    result.intersect(other)
    return result
  }

  difference(other: BitSet): BitSet {
    const result = this.clone()
    result.subtract(other)
    return result
  }

  symmetric_difference(other: BitSet): BitSet {
    const result = this.clone()
    result.symmetric_subtract(other)
    return result
  }

  select<T>(array: Arrayable<T>): Arrayable<T> {
    assert(this.size <= array.length, "Size mismatch")
    const {_array, _nwords, count, size} = this
    const result = new (array.constructor as ArrayableNew)<T>(count)
    let r = 0
    for (let k = 0, i = 0; i < _nwords; i++) {
      const word = _array[i]
      if (word == 0) {
        k += BitSet._word_length
      } else {
        for (let j = 0; j < BitSet._word_length && k < size; j++, k++) {
          // collect element if corresponding bit is 1
          if (((word >>> j) & 0b1) == 0b1) {
            result[r++] = array[k]
          }
        }
      }
    }
    return result
  }
}
