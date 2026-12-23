import * as array from "@bokehjs/core/util/array"
import {AssertionError} from "@bokehjs/core/util/assert"
import {expect} from "#framework/assertions"

describe("core/util/array module", () => {

  it("copy should return a new copy", () => {
    const a = [0, 1, 2]
    const b = array.copy(a)
    expect(b).to.be.equal([0, 1, 2])
    a[0] = 10
    expect(a).to.be.equal([10, 1, 2])
    expect(b).to.be.equal([0, 1, 2])
  })

  it("inplace_filter should retain matching values in order", () => {
    const values = [0, 1, 2, 3, 4]

    array.inplace_filter(values, (value) => value % 2 == 0)

    expect(values).to.be.equal([0, 2, 4])
  })

  it("inplace_filter should support empty, unchanged, and fully removed arrays", () => {
    const empty: number[] = []
    const unchanged = [0, 1, 2]
    const removed = [0, 1, 2]

    array.inplace_filter(empty, () => true)
    array.inplace_filter(unchanged, () => true)
    array.inplace_filter(removed, () => false)

    expect(empty).to.be.empty
    expect(unchanged).to.be.equal([0, 1, 2])
    expect(removed).to.be.empty
  })

  it("inplace_filter should pass original indices to the predicate", () => {
    const values = ["a", "b", "c", "d"]
    const indices: number[] = []

    array.inplace_filter(values, (_value, index) => {
      indices.push(index)
      return index >= 2
    })

    expect(indices).to.be.equal([0, 1, 2, 3])
    expect(values).to.be.equal(["c", "d"])
  })

  it("concat should append all arrays", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2]
    const c: number[] = []
    const d = [10, 20]
    expect(array.concat([a, b, c, d])).to.be.equal([0, 1, 2, 1, 5, 2, 10, 20])
  })

  it("contains should return true or false", () => {
    const a = [0, 1, 2]
    expect(array.contains(a, 0)).to.be.true
    expect(array.contains(a, 1)).to.be.true
    expect(array.contains(a, 5)).to.be.false
    expect(array.contains(a, null)).to.be.false
    expect(array.contains(a, undefined)).to.be.false
  })

  it("nth should return the correct index", () => {
    const a = [0, 1, 2]
    expect(array.nth(a, 0)).to.be.equal(0)
    expect(array.nth(a, 1)).to.be.equal(1)
    expect(array.nth(a, 5)).to.be.undefined
  })

  it("zip should zip two equal length arrays", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2]
    expect(array.zip(a, b)).to.be.equal([[0, 1], [1, 5], [2, 2]])
  })

  it("zip should use shorter length for unequal arrays", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2, 10]
    expect(array.zip(a, b)).to.be.equal([[0, 1], [1, 5], [2, 2]])
  })

  it("range should mimic python range", () => {
    expect(array.range(5)).to.be.equal([0, 1, 2, 3, 4])
    expect(array.range(0, 5)).to.be.equal([0, 1, 2, 3, 4])
    expect(array.range(1, 5)).to.be.equal([1, 2, 3, 4])
    expect(array.range(1, 5, 2)).to.be.equal([1, 3])
    expect(array.range(5, 0, 1)).to.be.equal([5, 4, 3, 2, 1])
    expect(array.range(5, 0, 2)).to.be.equal([5, 3, 1])
  })

  it("range should work with fractional step", () => {
    expect(array.range(0, 2, 0.5)).to.be.equal([0, 0.5, 1, 1.5])
  })

  it("unzip should use generate two arrays in a list", () => {
    expect(array.unzip<unknown>([])).to.be.equal([])

    const a = [0, 1, 2]
    const b = [1, 5, 2]
    expect(array.unzip([[0, 1], [1, 5], [2, 2]])).to.be.equal([a, b])
  })

  it("sorted() should return a sorted copy in natural order", () => {
    expect(array.sorted([])).to.be.equal([])
    expect(array.sorted([10, 9, 1, 100])).to.be.equal([1, 9, 10, 100])
    expect(array.sorted([-1, -10, 0.5])).to.be.equal([-10, -1, 0.5])
    expect(array.sorted(["b", "c", "a", "B"])).to.be.equal(["B", "a", "b", "c"])
    expect(array.sorted(new Set([3, 11, 2]))).to.be.equal([2, 3, 11])

    const input = [2, 1]
    expect(array.sorted(input)).to.be.equal([1, 2])
    expect(input).to.be.equal([2, 1])
  })

  it("sort() should sort in place in natural order", () => {
    const numbers = [10, 9, 1, 100]
    array.sort(numbers)
    expect(numbers).to.be.equal([1, 9, 10, 100])

    const strings = ["b", "c", "a", "B"]
    array.sort(strings)
    expect(strings).to.be.equal(["B", "a", "b", "c"])

    const typed = new Float64Array([10, NaN, 9, -1])
    array.sort(typed)
    expect(typed).to.be.equal(new Float64Array([-1, 9, 10, NaN]))
  })

  it("sort_by() should return a copy stably sorted by keys in natural order", () => {
    expect(array.sort_by([], (x: number) => x)).to.be.equal([])
    expect(array.sort_by([10, 9, 1, 100], (x) => x)).to.be.equal([1, 9, 10, 100])
    expect(array.sort_by(["b", "c", "a"], (x) => x)).to.be.equal(["a", "b", "c"])
    expect(array.sort_by([{k: 2, v: "a"}, {k: 1, v: "b"}, {k: 2, v: "c"}], ({k}) => k))
      .to.be.equal([{k: 1, v: "b"}, {k: 2, v: "a"}, {k: 2, v: "c"}])
    expect(array.sort_by(new Float32Array([3, 10, 2]), (x) => x)).to.be.equal([2, 3, 10])
    expect(array.sort_by(new Set(["bb", "a", "ccc"]), (x) => -x.length)).to.be.equal(["ccc", "bb", "a"])

    let calls = 0
    array.sort_by([3, 1, 2], (x) => (calls++, x))
    expect(calls).to.be.equal(3)

    const input = [2, 1]
    expect(array.sort_by(input, (x) => x)).to.be.equal([1, 2])
    expect(input).to.be.equal([2, 1])
  })

  it("uniq should return only the uniq values of an array", () => {
    expect(array.uniq([0, 1, 2])).to.be.equal([0, 1, 2])
    expect(array.uniq([0, 1, 2, 1, 2])).to.be.equal([0, 1, 2])
    expect(array.uniq([0, 1, 2, 1, 2, null])).to.be.equal([0, 1, 2, null])
    expect(array.uniq([0, 1, 2, 1, 2, null, null])).to.be.equal([0, 1, 2, null])
    expect(array.uniq([0, 1, 2, 1, 2, undefined])).to.be.equal([0, 1, 2, undefined])
  })

  it("uniq_sorted() should return sorted unique values if they are orderable", () => {
    expect(array.uniq_sorted([])).to.be.equal([])
    expect(array.uniq_sorted([3, 1, 2, 1, 3])).to.be.equal([1, 2, 3])
    expect(array.uniq_sorted([10, 9, 100, 9])).to.be.equal([9, 10, 100])
    expect(array.uniq_sorted(new Float64Array([0.5, -1, 0.5]))).to.be.equal([-1, 0.5])
    expect(array.uniq_sorted(["b", "c", "a", "b"])).to.be.equal(["a", "b", "c"])

    const input = [2, 1, 2]
    expect(array.uniq_sorted(input)).to.be.equal([1, 2])
    expect(input).to.be.equal([2, 1, 2])
  })

  it("uniq_sorted() should preserve the order of first appearance otherwise", () => {
    expect(array.uniq_sorted([2, "b", 1, "a", 2])).to.be.equal([2, "b", 1, "a"])
    expect(array.uniq_sorted([2, null, 1, null])).to.be.equal([2, null, 1])
    expect(array.uniq_sorted([true, false, true])).to.be.equal([true, false])
  })

  it("union() should return an array of unique values from all arrays", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2]
    expect(array.union(a, b)).to.be.equal([0, 1, 2, 5])
  })

  it("intersection() should return an array of values in first array found in all others", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2]
    expect(array.intersection(a, b)).to.be.equal([1, 2])
    expect(array.intersection(a, [])).to.be.equal([])
    expect(array.intersection(a, [10, 20])).to.be.equal([])
    expect(array.intersection(a, b, [2])).to.be.equal([2])
  })

  it("difference() should return an array of values from the first array not in all others", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2]
    expect(array.difference(a, b)).to.be.equal([0])
    expect(array.difference(a, [])).to.be.equal([0, 1, 2])
    expect(array.difference(a, [10, 20])).to.be.equal([0, 1, 2])
    expect(array.difference(a, b, [2])).to.be.equal([0])
    expect(array.difference(a, b, [0])).to.be.equal([])
  })

  it("symmetric_difference() should return an array of values from either one array or the other, but not both", () => {
    const a = [0, 1, 2]
    const b = [1, 5, 2]
    expect(array.symmetric_difference(a, b)).to.be.equal([0, 5])
    expect(array.symmetric_difference(a, [])).to.be.equal([0, 1, 2])
    expect(array.symmetric_difference([], b)).to.be.equal([1, 5, 2])
  })

  it("split() should allow to split an array into chunks", () => {
    expect(array.split([], null)).to.be.equal([[]])
    expect(array.split([1], null)).to.be.equal([[1]])
    expect(array.split([null], null)).to.be.equal([[], []])
    expect(array.split([1, null], null)).to.be.equal([[1], []])
    expect(array.split([null, 2], null)).to.be.equal([[], [2]])
    expect(array.split([1, null, 2], null)).to.be.equal([[1], [2]])
    expect(array.split([0, 1, null, 2, null, 3, 4, 5], null)).to.be.equal([[0, 1], [2], [3, 4, 5]])
  })

  it("linspace should return an array of a given length between two given numbers", () => {
    expect(array.linspace(2, 3, 5)).to.be.equal([2, 2.25, 2.5, 2.75, 3])
    expect(array.linspace(2, 3).length).to.be.equal(100)
    expect(() => array.linspace(2, 3, NaN)).to.throw(RangeError)
    expect(array.linspace(NaN, NaN).length).to.be.equal(100)
  })

  it("linspace should support num less than 2", () => {
    expect(array.linspace(0, 1, 0)).to.be.equal([])
    expect(array.linspace(0, 1, 1)).to.be.equal([0])
  })

  it("logspace should return an array of a given length between two given exponents", () => {
    expect(array.logspace(0, 4, 5)).to.be.equal([1, 10, 100, 1000, 10000])
    expect(array.linspace(0, 4).length).to.be.equal(100)
    expect(() => array.logspace(0, 4, NaN)).to.throw(RangeError)
    expect(array.logspace(NaN, NaN).length).to.be.equal(100)
  })

  it("logspace should support base other than 10", () => {
    expect(array.logspace(0, 4, 5, 5)).to.be.equal([1, 5, 25, 125, 625])
  })

  it("logspace should support num less than 2", () => {
    expect(array.logspace(0, 1, 0)).to.be.equal([])
    expect(array.logspace(0, 1, 1)).to.be.equal([1])
  })

  it("transpose should return the given array with transposed axes", () => {
    expect(array.transpose([[1, 2], [3, 4]])).to.be.equal([[1, 3], [2, 4]])
    expect(array.transpose([[1, 2, 3, 4], [5, 6, 7, 8]])).to.be.equal([[1, 5], [2, 6], [3, 7], [4, 8]])
    expect(array.transpose([[1, null, 3, undefined], [NaN]])).to.be.equal([[1, NaN], [null, undefined], [3, undefined], [undefined, undefined]])
  })

  it("remove_at should remove an item from an array at the specified index", () => {
    expect(array.remove_at([1, 2, 3, 4], 1)).to.be.equal([1, 3, 4])
    expect(array.remove_at([1, 2, 3, 4], 5)).to.be.equal([1, 2, 3, 4])
    expect(() => array.remove_at([NaN], NaN)).to.throw(AssertionError)
  })

  it("clear should remove all items from a given array", () => {
    const arr = [1, 2, 3, 4]
    array.clear(arr)
    expect(arr.length).to.be.equal(0)
  })

  it("reversed should return the given array in reversed order", () => {
    expect(array.reversed([1, 2, 3, 4])).to.be.equal([4, 3, 2, 1])
    expect(array.reversed([null, NaN, undefined, 0, 1])).to.be.equal([1, 0, undefined, NaN, null])
  })

  it("repeat should create an array of a given length with repeated values", () => {
    expect(array.repeat(4, 3)).to.be.equal([4, 4, 4])
    expect(array.repeat([1, 2], 3)).to.be.equal([[1, 2], [1, 2], [1, 2]])
    expect(() => array.repeat(4, NaN)).to.throw(RangeError)
  })

  it("argmin should return the index of the lowest value along an axis", () => {
    expect(array.argmin([1, 2, 3, 4])).to.be.equal(0)
    expect(array.argmin([4, 3, 2, 1])).to.be.equal(3)
  })

  it("argmax should return the index of the highest value along an axis", () => {
    expect(array.argmax([1, 2, 3, 4])).to.be.equal(3)
    expect(array.argmax([4, 3, 2, 1])).to.be.equal(0)
  })

  it("argsort should return the permutation indices for sorting an array", () => {
    expect(array.argsort([])).to.be.equal([])
    expect(array.argsort([2])).to.be.equal([0])
    expect(array.argsort([1, 2, 3, 4])).to.be.equal([0, 1, 2, 3])
    expect(array.argsort([4, 3, 2, 1])).to.be.equal([3, 2, 1, 0])
    expect(array.argsort([2, 4, 1, 3])).to.be.equal([2, 0, 3, 1])
    expect(array.argsort([2, 1, 2, 1])).to.be.equal([1, 3, 0, 2])
    expect(array.argsort(["b", "c", "a"])).to.be.equal([2, 0, 1])
    expect(array.argsort(new Float64Array([10, 9, 100]))).to.be.equal([1, 0, 2])
  })

  it("should support resize() function", () => {
    expect(array.resize([1, 2, 3], 0, 0)).to.be.equal([])
    expect(array.resize([1, 2, 3], 1, 0)).to.be.equal([1])
    expect(array.resize([1, 2, 3], 2, 0)).to.be.equal([1, 2])
    expect(array.resize([1, 2, 3], 3, 0)).to.be.equal([1, 2, 3])
    expect(array.resize([1, 2, 3], 4, 0)).to.be.equal([1, 2, 3, 0])
    expect(array.resize([1, 2, 3], 5, 0)).to.be.equal([1, 2, 3, 0, 0])
    expect(array.resize([1, 2, 3], 5, null)).to.be.equal([1, 2, 3, null, null])
    expect(array.resize([1, 2, 3], 5)).to.be.equal((() => {
      const array = new Array(5)
      array[0] = 1
      array[1] = 2
      array[2] = 3
      return array
    })())
  })
})
