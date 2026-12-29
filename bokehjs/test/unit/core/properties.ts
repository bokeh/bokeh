import {expect, expect_not_null} from "#framework/assertions"

import * as p from "@bokehjs/core/properties"
import * as enums from "@bokehjs/core/enums"
import {Float} from "@bokehjs/core/kinds"
import {keys} from "@bokehjs/core/util/object"
import {range} from "@bokehjs/core/util/array"
import {ndarray} from "@bokehjs/core/util/ndarray"

import type {Color} from  "@bokehjs/core/types"
import type {Arrayable} from "@bokehjs/core/types"
import {HasProps} from  "@bokehjs/core/has_props"
import type {Factor} from "@bokehjs/models/ranges/factor_range"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {named_colors} from  "@bokehjs/core/util/svg_colors"
import {Transform} from  "@bokehjs/models/transforms/transform"
import {Expression} from  "@bokehjs/models/expressions/expression"
import {BitSet} from "@bokehjs/core/util/bitset"
import {Serializer} from "@bokehjs/core/serialization"

const {PI} = Math

class TestTransform extends Transform {
  compute(x: number): number {
    return x+1
  }
  v_compute(xs: number[]): number[] {
    const ret =  []
    for (let i = 0, n = xs.length; i < n; i++) {
      ret.push(xs[i] + i)
    }
    return ret
  }
}

class TestExpression extends Expression {
  _v_compute(source: ColumnDataSource): number[] {
    const n = source.get_length()
    expect_not_null(n)
    return range(n)
  }
}

namespace Some {
  export type Attrs = p.AttrsOf<Props>

  export type Props = HasProps.Props & {
    anchor: p.Property<enums.Anchor>
    any: p.Property<any>
    array: p.Property<number[]>
    boolean: p.Property<boolean>
    color: p.Property<Color>
    instance_has_props: p.Property<HasProps>
    instance_bitset: p.Property<BitSet>
    number: p.Property<number>
    int: p.Property<number>
    angle: p.Property<number>
    percent: p.Property<number>
    string: p.Property<string>
    font_size: p.Property<string>
    font: p.Property<string>
    direction: p.Property<enums.Direction>
    angle_spec: p.AngleSpec
    nullable_angle_spec: p.UnitsSpec<number | null, enums.AngleUnits>
    nullable_distance_spec: p.UnitsSpec<number | null, enums.SpatialUnits>
    nullable_int_spec: p.VectorSpec<number | null>
    nullable_number_spec: p.VectorSpec<number | null>
    nullable_size_spec: p.VectorSpec<number | null>
    nullable_string_scalar: p.ScalarSpec<string | null>
    nullable_string_spec: p.VectorSpec<string | null>
    nullable_color_spec: p.ColorSpec
    nullable_coordinate_spec: p.BaseCoordinateSpec<number | Factor | null> & {readonly dimension: "x"}
    boolean_spec: p.BooleanSpec
    color_spec: p.ColorSpec
    coordinate_spec: p.CoordinateSpec
    coordinate_seq_spec: p.CoordinateSeqSpec
    distance_spec: p.DistanceSpec
    font_size_spec: p.FontSizeSpec
    marker_spec: p.MarkerSpec
    number_spec: p.NumberSpec
    string_spec: p.StringSpec
  }
}

interface Some extends Some.Attrs {}

class Some extends HasProps {
  declare properties: Some.Props

  constructor(attrs?: Partial<Some.Attrs>) {
    super(attrs)
  }

  static {
    this.define<Some.Props>((kinds) => ({
      anchor: [ enums.Anchor ],
      any: [ kinds.Any ],
      array: [ kinds.List(kinds.Float) ],
      boolean: [ kinds.Bool ],
      color: [ kinds.Color ],
      instance_has_props: [ kinds.Ref(HasProps) ],
      instance_bitset: [ kinds.Ref(BitSet) ],
      number: [ kinds.Float ],
      int: [ kinds.Int ],
      angle: [ kinds.Angle ],
      percent: [ kinds.Percent ],
      string: [ kinds.Str ],
      font_size: [ kinds.FontSize ],
      font: [ kinds.Font ],
      direction: [ enums.Direction ],
      angle_spec: [ p.AngleSpec ],
      nullable_angle_spec: [ p.Nullable(p.AngleSpec), null ],
      nullable_distance_spec: [ p.Nullable(p.DistanceSpec), null ],
      nullable_int_spec: [ p.Nullable(p.IntSpec), null ],
      nullable_number_spec: [ p.Nullable(p.NumberSpec), null ],
      nullable_size_spec: [ p.Nullable(p.ScreenSizeSpec), null ],
      nullable_string_scalar: [ p.Nullable(p.StringScalar), null ],
      nullable_string_spec: [ p.Nullable(p.StringSpec), null ],
      nullable_color_spec: [ p.Nullable(p.ColorSpec), null ],
      nullable_coordinate_spec: [ p.Nullable(p.XCoordinateSpec), null ],
      boolean_spec: [ p.BooleanSpec ],
      color_spec: [ p.ColorSpec ],
      coordinate_spec: [ p.XCoordinateSpec ],
      coordinate_seq_spec: [ p.XCoordinateSeqSpec ],
      distance_spec: [ p.DistanceSpec ],
      font_size_spec: [ p.FontSizeSpec ],
      marker_spec: [ p.MarkerSpec ],
      number_spec: [ p.NumberSpec ],
      string_spec: [ p.StringSpec ],
    }))
  }
}

describe("properties module", () => {

  describe("nullable specs", () => {
    it("should expose declared nullability without inspecting column values", () => {
      const obj = Some.create()
      expect(obj.properties.angle_spec.is_nullable).to.be.false
      expect(obj.properties.number_spec.is_nullable).to.be.false
      expect(obj.properties.nullable_angle_spec.is_nullable).to.be.true
      expect(obj.properties.nullable_int_spec.is_nullable).to.be.true
      expect(obj.properties.color_spec.is_nullable).to.be.true
      const angle = p.Nullable(p.AngleSpec)
      expect(p.Nullable(angle)).to.be.identical(angle)
    })

    it("should preserve specialized array conversions and nulls", () => {
      const obj = Some.create({nullable_int_spec: {field: "ints"}, nullable_coordinate_spec: {field: "dates"}})
      const source = ColumnDataSource.create({data: {ints: [1.8, null, 2.2], dates: ["2026-01-01", null, "2026-01-02"]}})
      expect(obj.properties.nullable_int_spec.array(source)).to.be.equal([1, null, 2])
      expect(obj.properties.nullable_coordinate_spec.array(source, true)).to.be.equal([1767225600000, null, 1767312000000])
      source.data = {ints: [1.8, 2.2], dates: ["2026-01-01", "2026-01-02"]}
      expect(obj.properties.nullable_int_spec.array(source)).to.be.equal(new Int32Array([1, 2]))
      expect(obj.properties.nullable_coordinate_spec.array(source, true)).to.be.equal([1767225600000, 1767312000000])
    })

    it("should retain numeric precision and integer conversion across nulls", () => {
      const {nullable_number_spec: numbers, nullable_int_spec: ints} = Some.create().properties
      const values = [1.75, -2.25, 2**31]
      expect(numbers.v_materialize(values)).to.be.equal(new Float64Array(values))
      expect(ints.v_materialize(values)).to.be.equal(new Int32Array(values))

      const mixed = [null, 1.75, -2.25, null, null, 2**31, null]
      expect(numbers.v_materialize(mixed)).to.be.equal(mixed)
      expect(ints.v_materialize(mixed)).to.be.equal([null, 1, -2, null, null, -(2**31), null])
    })

    it("should decode a custom vector exactly once when restoring nulls", () => {
      class OffsetVector extends p.UniformVector<number> {
        override get(i: number): number {
          return super.get(i) + 1
        }
      }
      class OffsetSpec extends p.NumberSpec {
        override vector(values: Arrayable<number>): OffsetVector {
          return new OffsetVector(values)
        }
      }
      const NullableOffset = p.Nullable(OffsetSpec)
      const prop = new NullableOffset(Some.create(), "offset", Float, () => null)
      prop.initialize({field: "x"})
      const source = ColumnDataSource.create({data: {x: [1, null, 3]}})
      expect([...prop.uniform(source)]).to.be.equal([2, null, 4])
      source.data = {x: [1, 3]}
      expect(prop.uniform(source)).to.be.instanceof(OffsetVector)
    })

    it("should preserve color interpretation through nulls, filtering and updates", () => {
      const obj = Some.create({nullable_color_spec: {field: "colors"}, color_spec: {field: "colors"}})
      const source = ColumnDataSource.create({data: {colors: ["green", null, "blue"]}})
      const expected = obj.properties.color_spec.uniform(source)
      const values = obj.properties.nullable_color_spec.uniform(source)
      expect(values.constructor).to.be.identical(expected.constructor)
      expect([...values]).to.be.equal([...expected])
      expect([...values.select(BitSet.from_indices(3, [0, 1]))]).to.be.equal([expected.get(0), expected.get(1)])
      obj.nullable_color_spec = "green"
      expect(obj.properties.nullable_color_spec.uniform(source).get(0)).to.be.equal(expected.get(0))
      obj.nullable_color_spec = {field: "colors"}
      source.data = {colors: ["green", "blue"]}
      expect([...obj.properties.nullable_color_spec.uniform(source)]).to.be.equal([...obj.properties.color_spec.uniform(source)])
    })

    it("should reuse already-nullable color specs and their null encoding", () => {
      expect(p.Nullable(p.ColorSpec)).to.be.identical(p.ColorSpec)
      expect(p.Nullable(p.ColorScalar)).to.be.identical(p.ColorScalar)
      const obj = Some.create({nullable_color_spec: null, color_spec: null})
      const source = ColumnDataSource.create()
      expect(obj.properties.nullable_color_spec.uniform(source).get(0)).to.be.equal(0)
      expect(obj.properties.nullable_color_spec.uniform(source).get(0)).to.be.equal(obj.properties.color_spec.uniform(source).get(0))
      obj.nullable_color_spec = {value: null}
      expect(obj.properties.nullable_color_spec.uniform(source).get(0)).to.be.equal(0)
    })

    it("should reuse string and distance columns with nulls", () => {
      const obj = Some.create({nullable_string_spec: {field: "text"}, nullable_distance_spec: {field: "width"}})
      const source = ColumnDataSource.create({data: {text: ["a", null, "b"], width: [1, null, 3]}})
      const {nullable_string_spec, nullable_distance_spec} = obj.properties
      const text = nullable_string_spec.uniform(source)
      const width = nullable_distance_spec.uniform(source)
      expect(text).to.be.instanceof(p.UniformVector)
      expect(width).to.be.instanceof(p.UniformVector)
      if (text.is_Vector() && width.is_Vector()) {
        expect(source.get_column("text")).to.be.identical(text.array)
        expect(source.get_column("width")).to.be.identical(width.array)
      }
      expect(nullable_distance_spec.array(source)).to.be.equal([1, null, 3])
    })

    it("should skip null checks on typed arrays", () => {
      class Column extends Int32Array {
        override indexOf(): number {
          throw new Error("unexpected search in a typed array")
        }

        override [Symbol.iterator](): never {
          throw new Error("unexpected iteration over a typed array")
        }
      }

      const values = new Column([1, 2])
      const prop = Some.create().properties.nullable_int_spec
      expect(prop.v_materialize(values)).to.be.identical(values)
      const source = ColumnDataSource.create({data: {x: values}})
      prop.set_value({field: "x"})
      expect(prop.array(source)).to.be.equal(new Int32Array([1, 2]))
    })

    it("should serialize explicit null values with units", () => {
      const obj = Some.create({nullable_angle_spec: {value: null, units: "deg"}})
      expect(new Serializer().encode(obj.nullable_angle_spec)).to.be.equal({type: "value", value: null, units: "deg"})
      expect(new Serializer({compact: true}).encode(obj.nullable_angle_spec)).to.be.equal({$value: null, units: "deg"})
    })

    it("should compose with scalar specs and retain specialized validation", () => {
      const obj = Some.create()
      const source = ColumnDataSource.create()
      expect(obj.properties.nullable_string_scalar.uniform(source).get(0)).to.be.null
      obj.nullable_string_scalar = {value: "text"}
      expect(obj.properties.nullable_string_scalar.uniform(source).get(0)).to.be.equal("text")
      expect(obj.properties.nullable_size_spec.uniform(source).get(0)).to.be.null
      expect(() => obj.nullable_size_spec = -1).to.throw(p.ValidationError)
    })

    it("should retain units and preserve literal nulls", () => {
      const obj = Some.create({nullable_angle_spec: {value: null, units: "deg"}})
      const spec = obj.properties.nullable_angle_spec
      const source = ColumnDataSource.create({data: {angles: [180, null, 360]}})
      expect(spec).to.be.instanceof(p.AngleSpec)
      expect(spec.units).to.be.equal("deg")
      expect(spec.uniform(source).get(0)).to.be.null
      obj.nullable_angle_spec = {value: 180, units: "deg"}
      expect(spec.uniform(source).get(0)).to.be.equal(-PI)
      obj.nullable_angle_spec = null
      expect(spec.uniform(source).get(0)).to.be.null
    })

    it("should preserve column nulls through conversion, selection and updates", () => {
      const obj = Some.create({nullable_angle_spec: {field: "angles", units: "turn"}})
      const spec = obj.properties.nullable_angle_spec
      const source = ColumnDataSource.create({data: {angles: [0, null, 1]}})
      const values = spec.uniform(source)
      expect(spec.v_materialize([0, null, 1])).to.be.equal([...values])
      expect(values.get(0)).to.be.equal(0)
      expect(values.get(1)).to.be.null
      expect(values.get(2)).to.be.equal(new Float32Array([-2*PI])[0])
      const selected = values.select(BitSet.from_indices(3, [1, 2]))
      expect(selected.get(0)).to.be.null
      expect(selected.get(1)).to.be.equal(values.get(2))
      source.data = {angles: [null, 0, null]}
      expect([...spec.uniform(source)]).to.be.equal([null, 0, null])
    })

    it("should preserve expression nulls and pass nullable values to transforms", () => {
      const expr = class extends Expression {
        _v_compute(): (number | null)[] {
          return [null, 180]
        }
      }
      const transform = class extends Transform<number | null, number | null> {
        compute(value: number | null): number | null {
          return value === null ? null : value*2
        }
        v_compute(values: Arrayable<number | null>): (number | null)[] {
          return Array.from(values, (value) => this.compute(value))
        }
      }
      const obj = Some.create({nullable_angle_spec: {expr: expr.create(), transform: transform.create(), units: "deg"}})
      const source = ColumnDataSource.create({data: {x: [0, 1]}})
      const values = obj.properties.nullable_angle_spec.uniform(source)
      expect(values.get(0)).to.be.null
      expect(values.get(1)).to.be.equal(new Float32Array([-2*PI])[0])
      obj.nullable_angle_spec = {value: null, transform: transform.create(), units: "deg"}
      expect(obj.properties.nullable_angle_spec.uniform(source).get(0)).to.be.null
    })

    it("should preserve nulls in numeric arrays and keep nonnullable conversion", () => {
      const obj = Some.create({nullable_int_spec: {field: "x"}, angle_spec: {value: 180, units: "deg"}})
      const source = ColumnDataSource.create({data: {x: [1, null, 3]}})
      expect([...obj.properties.nullable_int_spec.uniform(source)]).to.be.equal([1, null, 3])
      expect(obj.properties.nullable_int_spec.array(source)).to.be.equal([1, null, 3])
      source.data = {x: [null, null]}
      expect([...obj.properties.nullable_int_spec.uniform(source)]).to.be.equal([null, null])
      expect(obj.properties.nullable_int_spec.array(source)).to.be.equal([null, null])
      expect(obj.properties.angle_spec.uniform(source).get(0)).to.be.equal(-PI)
    })
  })

  describe("Property", () => {
    it("validate() should throw an instance of ValidationError", () => {
      const obj = Some.create()
      expect(() => obj.properties.int.validate(0.5)).to.throw(p.ValidationError)
    })
  })

  describe("coordinate date materialization", () => {

    it("should not copy numeric coordinates containing NaN", () => {
      const values = [1, NaN, 3]
      const source = ColumnDataSource.create({data: {x: values}})
      const obj = Some.create({coordinate_spec: {field: "x"}})

      expect(obj.properties.coordinate_spec.array(source, true) === values).to.be.true
    })

    it("should not copy nested numeric coordinates containing NaN", () => {
      const values = [[1, NaN, 3]]
      const source = ColumnDataSource.create({data: {xs: values}})
      const obj = Some.create({coordinate_seq_spec: {field: "xs"}})

      expect(obj.properties.coordinate_seq_spec.array(source, true) === values).to.be.true
    })
  })

  describe("CoordinateSeqSpec", () => {
    it("preserves empty shaped coordinate rows", () => {
      for (const shape of [[0, 3], [2, 0]]) {
        const source = ColumnDataSource.create({data: {xs: ndarray(new Float64Array(), {shape})}})
        const obj = Some.create({coordinate_seq_spec: {field: "xs"}})
        const rows = obj.properties.coordinate_seq_spec.array(source)
        expect(Array.from(rows, (row) => Array.from(row as ArrayLike<number>)))
          .to.be.equal(Array.from({length: shape[0]}, () => []))
      }
    })

    it("materializes dates in shaped coordinate rows", () => {
      const xs = ndarray(["2025-01-01", "2025-01-02"], {dtype: "object", shape: [1, 2]})
      const source = ColumnDataSource.create({data: {xs}})
      const obj = Some.create({coordinate_seq_spec: {field: "xs"}})
      const rows = obj.properties.coordinate_seq_spec.array(source, true)
      expect(Array.from(rows, (row) => Array.from(row as ArrayLike<number>)))
        .to.be.equal([[Date.UTC(2025, 0, 1), Date.UTC(2025, 0, 2)]])
    })
  })

  function enum_validation_errors(prop: p.Property<unknown>): void {
    expect(prop.valid(true)).to.be.false
    expect(prop.valid(10)).to.be.false
    expect(prop.valid(10.2)).to.be.false
    expect(prop.valid("foo")).to.be.false
    expect(prop.valid({})).to.be.false
    expect(prop.valid([])).to.be.false
    expect(prop.valid(null)).to.be.false
    expect(prop.valid(undefined)).to.be.false
    expect(prop.valid(Some.create())).to.be.false
  }

  describe("isSpec", () => {

    it("should identify field specs", () => {
      expect(p.isSpec({field: "foo"})).to.be.true
      expect(p.isSpec({field: "field"})).to.be.true // check corner case
    })

    it("should identify value specs", () => {
      expect(p.isSpec({value: "foo"})).to.be.true
    })

    it("should identify expr specs", () => {
      expect(p.isSpec({expr: "foo"})).to.be.true
    })

    it("should reject non-specs", () => {
      expect(p.isSpec(1)).to.be.false
      expect(p.isSpec({})).to.be.false
      expect(p.isSpec([])).to.be.false
      expect(p.isSpec(null)).to.be.false
      expect(p.isSpec(undefined)).to.be.false
    })

    it("should reject bad specs", () => {
      expect(p.isSpec({expr: "foo", value: "bar"})).to.be.false
      expect(p.isSpec({expr: "foo", field: "bar"})).to.be.false
      expect(p.isSpec({field: "foo", value: "bar"})).to.be.false
      expect(p.isSpec({field: "foo", value: "bar", expr: "baz"})).to.be.false
    })
  })

  describe("Property", () => {
    describe("construction", () => {

      /*
      it("should set undefined property attr value to null if no default is given", () => {
        const obj = new Some({a: {}})
        new MyProperty(obj, 'b')
        expect(obj.b).to.be.null
      })

      // it("should set undefined property attr value if a default is given", () => {
      //   const obj = new Some({a: {}})
      //   new MyProperty(obj, 'b', function(): number { return 10 } )
      //   expect(obj.b).to.be.equal(10)
      // })

      // it("should throw an Error for missing specifications", () => {
      //   function fn(): void {
      //     new MyProperty(new Some({a: {}}), 'a')
      //   }
      //   expect(fn).to.throw(Error, /^Invalid property specifier .*, must have exactly one of/)
      // })

      // it("should throw an Error for too many specifications", () => {
      //   function fn(): void {
      //     new MyProperty(new Some({a: {field: "foo", value:"bar"}}), 'a')
      //   }
      //   expect(fn).to.throw(Error, /^Invalid property specifier .*, must have exactly one of/)
      // })

      it("should throw an Error if a field spec is not a string", () => {
        function fn(): void {
          new MyProperty(new SomeSpecHasProps({a: {field: 10}}), 'a')
        }
        expect(fn).to.throw(Error, /^field value for property '.*' is not a string$/)
      })
      */

      it("should set a spec for object attr values", () => {
        const obj0 = Some.create({number_spec: {value: 0}})
        expect(obj0.number_spec).to.be.equal({value: 0})

        const obj1 = Some.create({number_spec: {field: "some_field"}})
        expect(obj1.number_spec).to.be.equal({field: "some_field"})

        const expr = TestExpression.create()
        const obj2 = Some.create({number_spec: {expr}})
        expect(obj2.number_spec).to.be.equal({expr})
      })

      /*
      it("should set a value spec for non-object attr values", () => {
        const obj = new Some({a: 10})
        const prop = new MyProperty(, 'a')
        expect(prop.spec).to.be.equal({value: 10})
      })
      */
    })

    describe("value", () => {
      /*
      it("should return a value if there is a value spec", () => {
        const p1 = new MyProperty(new Some(fixed), 'a')
        expect(p1.value()).to.be.equal(1)
        const p2 = new MyProperty(new Some(spec_value), 'a')
        expect(p2.value()).to.be.equal(2)
      })

      it("should return a transformed value if there is a value spec with transform", () => {
        const obj = new Some(spec_value_trans)
        const prop = new MyProperty(, 'a')
        expect(prop.value()).to.be.equal(3)
      })

      it("should allow a fixed null value", () => {
        const obj = new Some(spec_value_null)
        const prop = new MyProperty(, 'a')
        expect(prop.value()).to.be.null
      })

      it("should throw an Error otherwise", () => {
        function fn(): void {
          const obj = new Some(spec_field_only)
          const prop = new MyProperty(, 'a')
          prop.value()
        }
        expect(fn).to.throw(Error, "attempted to retrieve property value for property without value specification")
      })
      */
    })

    describe("array", () => {

      it("should return an array if there is a value spec", () => {
        const source = ColumnDataSource.create({data: {foo: [0, 1, 2, 3, 10]}})
        const obj1 = Some.create({number_spec: 1})
        const p1 = obj1.properties.number_spec
        const arr1 = p1.array(source)
        expect(arr1).to.be.equal(new Float64Array([1, 1, 1, 1, 1]))

        const obj2 = Some.create({number_spec: {value: 2}})
        const p2 = obj2.properties.number_spec
        const arr2 = p2.array(source)
        expect(arr2).to.be.equal(new Float64Array([2, 2, 2, 2, 2]))
      })

      it("should return an array if there is a valid expr spec", () => {
        const source = ColumnDataSource.create({data: {foo: [0, 1, 2, 3, 10]}})
        const obj = Some.create({number_spec: {expr: TestExpression.create()}})
        const prop = obj.properties.number_spec
        const arr = prop.array(source)
        expect(arr).to.be.equal(new Float64Array([0, 1, 2, 3, 4]))
      })

      it("should return an array if there is a valid field spec", () => {
        const source = ColumnDataSource.create({data: {foo: [0, 1, 2, 3, 10]}})
        const obj = Some.create({number_spec: {field: "foo"}})
        const prop = obj.properties.number_spec
        const arr = prop.array(source)
        expect(arr).to.be.equal(new Float64Array([0, 1, 2, 3, 10]))
      })

      it("should return an array if there is a valid field spec named 'field'", () => {
        const source = ColumnDataSource.create({data: {field: [0, 1, 2, 3, 10]}})
        const obj = Some.create({number_spec: {field: "field"}})
        const prop = obj.properties.number_spec
        const arr = prop.array(source)
        expect(arr).to.be.equal(new Float64Array([0, 1, 2, 3, 10]))
      })

      it("should throw an Error otherwise", () => {
        const source = ColumnDataSource.create({data: {bar: [1, 2, 3]}})
        const obj = Some.create({number_spec: {field: "foo"}})
        const prop = obj.properties.number_spec
        const arr = prop.array(source)
        expect(arr).to.be.equal(new Float64Array([NaN, NaN, NaN]))
      })

      it("should apply a spec transform to a field", () => {
        const source = ColumnDataSource.create({data: {foo: [0, 1, 2, 3, 10]}})
        const obj = Some.create({number_spec: {field: "foo", transform: TestTransform.create()}}) // XXX: transform
        const prop = obj.properties.number_spec
        const arr = prop.array(source)
        expect(arr).to.be.equal(new Float64Array([0, 2, 4, 6, 14]))
      })

      it("should apply a spec transform to a value array", () => {
        const source = ColumnDataSource.create({data: {foo: [0, 1, 2, 3, 10]}})
        const obj = Some.create({number_spec: {value: 2, transform: TestTransform.create()}}) // XXX: transform
        const prop = obj.properties.number_spec
        const arr = prop.array(source)
        expect(arr).to.be.equal(new Float64Array([2, 3, 4, 5, 6]))
      })

      describe("changing the property attribute value", () => {
        it("should trigger change on the property", () => {
          const obj = Some.create({string_spec: {value: "foo"}})
          const prop = obj.properties.string_spec
          const stuff = {called: false}
          prop.change.connect(() => stuff.called = true)
          obj.string_spec = {value: "bar"}
          expect(stuff.called).to.be.true
        })
      })

      it("should update the spec", () => {
        const obj = Some.create({string_spec: {value: "foo"}})
        const prop = obj.properties.string_spec
        obj.string_spec = {value: "bar"}
        expect(prop.get_value()).to.be.equal({value: "bar"})
      })
    })
  })

  describe("Anchor", () => {
    const obj = Some.create({anchor: "top_left"})
    const prop = obj.properties.anchor

    describe("valid", () => {
      it("should return undefined on anchor input", () => {
        for (const x of enums.Anchor) {
          expect(prop.valid(x)).to.be.true
        }
      })

      it("should throw an Error on other input", () => {
        enum_validation_errors(prop)
      })
    })
  })

  describe("Any", () => {
    class X {}
    const obj = Some.create({any: new X()})
    const prop = obj.properties.any

    describe("valid", () => {
      it("should not accept 'undefined'", () => {
        expect(prop.valid(undefined)).to.be.false
      })

      it("should accept any other value", () => {
        for (const x of [true, null, 10, 10.2, "foo", [1, 2, 3], {}, Some.create(), new X()]) {
          expect(prop.valid(x)).to.be.true
        }
      })
    })
  })

  describe("AngleSpec", () => {
    describe("normalize", () => {
      it("should multiply radians by -1", () => {
        const obj = Some.create({angle_spec: {value: 10, units: "rad"}})
        const prop = obj.properties.angle_spec
        expect(prop.materialize(-10)).to.be.equal(10)
        expect(prop.materialize(0)).to.be.equal(-0)
        expect(prop.materialize(10)).to.be.equal(-10)
        expect(prop.materialize(20)).to.be.equal(-20)
        expect(prop.v_materialize([-10, 0, 10, 20])).to.be.equal(new Float32Array([10, -0, -10, -20]))
      })

      it("should convert degrees to -1 * radians", () => {
        const obj = Some.create({angle_spec: {value: 10, units: "deg"}})
        const prop = obj.properties.angle_spec
        expect(prop.materialize(-180)).to.be.equal(PI)
        expect(prop.materialize(0)).to.be.equal(-0)
        expect(prop.materialize(180)).to.be.equal(-PI)
        expect(prop.v_materialize([-180, 0, 180])).to.be.equal(new Float32Array([PI, -0, -PI]))
      })
    })
  })

  describe("Array", () => {
    const obj = Some.create({array: [1, 2, 3]})
    const prop = obj.properties.array

    describe("valid", () => {
      it("should return undefined on array input", () => {
        expect(prop.valid([])).to.be.true
        expect(prop.valid([1, 2, 3])).to.be.true
        expect(prop.valid(new Float32Array([1, 2, 3]))).to.be.false
      })

      it("should throw an Error on non-array input", () => {
        expect(prop.valid(true)).to.be.false
        expect(prop.valid(10)).to.be.false
        expect(prop.valid(10.2)).to.be.false
        expect(prop.valid("foo")).to.be.false
        expect(prop.valid({})).to.be.false
        expect(prop.valid(null)).to.be.false
        expect(prop.valid(undefined)).to.be.false
      })
    })
  })

  describe("Bool", () => {
    const obj = Some.create({boolean: true})
    const prop = obj.properties.boolean

    describe("valid", () => {
      it("should return undefined on bool input", () => {
        expect(prop.valid(true)).to.be.true
        expect(prop.valid(false)).to.be.true
      })

      it("should throw an Error on non-boolean input", () => {
        expect(prop.valid(10)).to.be.false
        expect(prop.valid(10.2)).to.be.false
        expect(prop.valid("foo")).to.be.false
        expect(prop.valid({})).to.be.false
        expect(prop.valid([])).to.be.false
        expect(prop.valid(null)).to.be.false
        expect(prop.valid(undefined)).to.be.false
      })
    })
  })

  describe("Color", () => {
    const obj = Some.create({color: "#aabbccdd"})
    const prop = obj.properties.color

    describe("valid", () => {

      const good_tuples = [
        "rgb(255, 0, 0)",
        "rgba(200, 0, 0, 0.5)",
        "rgba(0, 255, 0, 0)",
        "rgba(0, 0, 255, 1)",
        "rgb(254.5, 0, 0)",
        "rgba(245.5, 0, 0, 0.5)",
        "rgba(255.0, 0, 0, 0.5)",
        "rgba(2550, 0, 0, 0.5)",
        "rgba(255, 0, 0, 5)",
        "rgb(255, 0, 0, 0)",
      ]

      const bad_tuples = [
        "rgba(255, 0, 0, 0.5, 0)",
        "rgb( )",
        "rgb(a, b, c)",
      ]

      it("should support hex string input", () => {
        expect(prop.valid("#aabbccdd")).to.be.true
      })

      it("should support integer input", () => {
        expect(prop.valid(0xff0080)).to.be.true
      })

      describe("should return undefined on good integer rgb and rgba tuples", () => {
        for (const good_tuple of good_tuples) {
          it(`${good_tuple}`, () => {
            expect(prop.valid(good_tuple)).to.be.true
          })
        }
      })

      describe("should throw Error on tuple with bad numerical values", () => {
        for (const bad_tuple of bad_tuples) {
          it(`${bad_tuple}`, () => {
            expect(prop.valid(bad_tuple)).to.be.false
          })
        }
      })

      it("should return undefined on svg color input", () => {
        for (const color of keys(named_colors)) {
          expect(prop.valid(color)).to.be.true
        }
      })

      it("should throw an Error on other input", () => {
        expect(prop.valid(true)).to.be.false
        expect(prop.valid(10.2)).to.be.false
        expect(prop.valid("foo")).to.be.false
        expect(prop.valid({})).to.be.false
        expect(prop.valid([])).to.be.false
        expect(prop.valid(null)).to.be.false
        expect(prop.valid(undefined)).to.be.false
      })
    })
  })

  describe("Direction", () => {
    const obj = Some.create({direction: "clock"})
    const prop = obj.properties.direction

    describe("valid", () => {
      it("should return undefined on direction input", () => {
        expect(prop.valid("clock")).to.be.true
        expect(prop.valid("anticlock")).to.be.true
      })

      it("should throw an Error on other input", () => {
        enum_validation_errors(prop)
      })
    })
  })

  describe("DistanceSpec", () => {

    describe("units", () => {
      it("should default to data units", () => {
        const obj = Some.create({distance_spec: {value: 10}})
        const prop = obj.properties.distance_spec
        expect(prop.units).to.be.equal("data")
      })

      it("should accept screen units", () => {
        const obj = Some.create({distance_spec: {value: 10, units: "screen"}})
        const prop = obj.properties.distance_spec
        expect(prop.units).to.be.equal("screen")
      })

      it("should accept data units", () => {
        const obj = Some.create({distance_spec: {value: 10, units: "data"}})
        const prop = obj.properties.distance_spec
        expect(prop.units).to.be.equal("data")
      })

      it("should throw an Error on bad units", () => {
        expect(() => {
          // @ts-expect-error Intentionally invalid spatial units.
          Some.create({distance_spec: {value: 10, units: "bad"}})
        }).to.throw(Error, "units must be one of screen, data; got: bad")
      })
    })
  })

  describe("Font", () => {
    const obj = Some.create({font: "times"})
    const prop = obj.properties.font

    describe("valid", () => {
      it("should return undefined on font input", () => {
        expect(prop.valid("")).to.be.true
        expect(prop.valid("helvetica")).to.be.true
      })

      it("should throw an Error on non-string input", () => {
        expect(prop.valid(true)).to.be.false
        expect(prop.valid(10)).to.be.false
        expect(prop.valid(10.2)).to.be.false
        expect(prop.valid({})).to.be.false
        expect(prop.valid([])).to.be.false
        expect(prop.valid(null)).to.be.false
        expect(prop.valid(undefined)).to.be.false
      })
    })
  })

  describe("Instance", () => {
    describe("of HasProps", () => {
      const obj = Some.create({instance_has_props: Some.create()})
      const prop = obj.properties.instance_has_props

      describe("valid", () => {
        it("should accept HasProps instances", () => {
          const value = Some.create()
          expect(prop.valid(value)).to.be.true
        })

        it("should not accept any other inputs", () => {
          expect(prop.valid(new BitSet(10))).to.be.false
          expect(prop.valid(true)).to.be.false
          expect(prop.valid(10)).to.be.false
          expect(prop.valid(10.2)).to.be.false
          expect(prop.valid("foo")).to.be.false
          expect(prop.valid({})).to.be.false
          expect(prop.valid([])).to.be.false
        })
      })

      it("should support may_have_refs", () => {
        expect(prop.may_have_refs).to.be.true
      })
    })

    describe("of BitSet", () => {
      const obj = Some.create({instance_bitset: new BitSet(10)})
      const prop = obj.properties.instance_bitset

      describe("valid", () => {
        it("should accept BitSet instances", () => {
          expect(prop.valid(new BitSet(10))).to.be.true
        })

        it("should not accept any other inputs", () => {
          expect(prop.valid(Some.create())).to.be.false
          expect(prop.valid(true)).to.be.false
          expect(prop.valid(10)).to.be.false
          expect(prop.valid(10.2)).to.be.false
          expect(prop.valid("foo")).to.be.false
          expect(prop.valid({})).to.be.false
          expect(prop.valid([])).to.be.false
        })
      })

      it("should support may_have_refs", () => {
        expect(prop.may_have_refs).to.be.false
      })
    })
  })

  describe("Number", () => {
    const obj = Some.create({number: 10})
    const prop = obj.properties.number

    describe("valid", () => {
      it("should return undefined on numeric input", () => {
        expect(prop.valid(10)).to.be.true
        expect(prop.valid(10.2)).to.be.true
      })

      it("should throw an Error on non-numeric input", () => {
        // expect(prop.valid(true) // XXX should this succeed?
        expect(prop.valid("foo")).to.be.false
        expect(prop.valid({})).to.be.false
        expect(prop.valid([])).to.be.false
        expect(prop.valid(null)).to.be.false
        expect(prop.valid(undefined)).to.be.false
        expect(prop.valid(Some.create())).to.be.false
      })
    })
  })

  describe("String", () => {
    const obj = Some.create({string: "foo"})
    const prop = obj.properties.string

    describe("valid", () => {
      it("should return undefined on string input", () => {
        expect(prop.valid("")).to.be.true
        expect(prop.valid("foo")).to.be.true
        expect(prop.valid("1")).to.be.true
      })

      it("should throw an Error on non-string input", () => {
        expect(prop.valid(true)).to.be.false
        expect(prop.valid(10)).to.be.false
        expect(prop.valid(10.2)).to.be.false
        expect(prop.valid({})).to.be.false
        expect(prop.valid([])).to.be.false
        expect(prop.valid(null)).to.be.false
        expect(prop.valid(undefined)).to.be.false
      })
    })
  })

  describe("ColorSpec", () => {
    describe("should support v_materialize()", () => {
      it("with dtype=uint8 and dim=1", () => {
        const array = new Uint8Array([0x11, 0x22])
        const input = ndarray(array, {dtype: "uint8", shape: [2]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x11, 0x11, 0xFF, 0x22, 0x22, 0x22, 0xFF]))
      })

      it("with dtype=uint8 and dim=2 and shape=[_, 3]", () => {
        const array = new Uint8Array([0x11, 0x22, 0x33, 0x22, 0x33, 0x44])
        const input = ndarray(array, {dtype: "uint8", shape: [2, 3]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0xFF, 0x22, 0x33, 0x44, 0xFF]))
      })

      it("with dtype=uint8 and dim=2 and shape=[_, 4]", () => {
        const array = new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x22, 0x33, 0x44, 0x55])
        const input = ndarray(array, {dtype: "uint8", shape: [2, 4]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x22, 0x33, 0x44, 0x55]))
      })

      it("with dtype=float32 and dim=2 and shape=[_, 3]", () => {
        const array = new Float32Array([0.068, 0.135, 0.200, 0.135, 0.200, 0.268])
        const input = ndarray(array, {dtype: "float32", shape: [2, 3]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0xFF, 0x22, 0x33, 0x44, 0xFF]))
      })

      it("with dtype=float32 and dim=2 and shape=[_, 4]", () => {
        const array = new Float32Array([0.068, 0.135, 0.200, 0.268, 0.135, 0.200, 0.268, 0.335])
        const input = ndarray(array, {dtype: "float32", shape: [2, 4]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x22, 0x33, 0x44, 0x55]))
      })

      it("with dtype=float64 and dim=2 and shape=[_, 3]", () => {
        const array = new Float64Array([0.068, 0.135, 0.200, 0.135, 0.200, 0.268])
        const input = ndarray(array, {dtype: "float64", shape: [2, 3]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0xFF, 0x22, 0x33, 0x44, 0xFF]))
      })

      it("with dtype=float64 and dim=2 and shape=[_, 4]", () => {
        const array = new Float64Array([0.068, 0.135, 0.200, 0.268, 0.135, 0.200, 0.268, 0.335])
        const input = ndarray(array, {dtype: "float64", shape: [2, 4]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x22, 0x33, 0x44, 0x55]))
      })

      it("with dtype=object and dim=1 (#RGB)", () => {
        const array = ["#112233", "#223344"]
        const input = ndarray(array, {dtype: "object", shape: [2]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0xFF, 0x22, 0x33, 0x44, 0xFF]))
      })

      it("with dtype=object and dim=1 (#RGBA)", () => {
        const array = ["#11223344", "#22334455"]
        const input = ndarray(array, {dtype: "object", shape: [2]})
        const obj = Some.create()
        const output = obj.properties.color_spec.v_materialize(input)
        expect(new Uint8Array(output.buffer)).to.be.equal(new Uint8Array([0x11, 0x22, 0x33, 0x44, 0x22, 0x33, 0x44, 0x55]))
      })
    })
  })
})
