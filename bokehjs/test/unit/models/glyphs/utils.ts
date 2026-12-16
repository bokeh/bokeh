import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {CoordinateTransform} from "@bokehjs/models/coordinates/coordinate_transform"
import {path_segments} from "@bokehjs/models/glyphs/marked_path"
import {clip_path_to_sector} from "@bokehjs/models/glyphs/utils"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {LinearScale} from "@bokehjs/models/scales/linear_scale"

const {hypot} = Math

describe("clip_path_to_sector()", () => {
  it("preserves original segments for Cartesian and full-circle mappings", async () => {
    const segments = path_segments([0, 3], [0, 4])
    const scale = LinearScale.create({source_range: Range1d.create(), target_range: Range1d.create()})
    const cartesian = new CoordinateTransform(scale, scale)
    expect(clip_path_to_sector(segments, cartesian)).to.be.identical(segments)
    const {view} = await display(polar_figure({tools: []}))
    expect(clip_path_to_sector(segments, view.polar_transform)).to.be.identical(segments)
  })

  it("starts separate clipped pieces with their original index and recomputed lengths", async () => {
    const {view} = await display(polar_figure({radial_range: [0, 10], angular_range: [0, 270], tools: []}))
    const coordinates = view.polar_transform
    const [ax, ay] = coordinates.compute(8, 10)
    const [bx, by] = coordinates.compute(8, 260)
    const segments = path_segments([ax, bx], [ay, by])
    segments[0].move = false
    const pieces = clip_path_to_sector(segments, coordinates)
    expect(pieces.length).to.be.equal(2)
    expect(pieces.map(({index, move}) => [index, move])).to.be.equal([[0, true], [0, true]])
    for (const piece of pieces) {
      expect(piece.length).to.be.similar(hypot(piece.sx1 - piece.sx0, piece.sy1 - piece.sy0))
      expect(piece.length < segments[0].length).to.be.true
    }
    expect(segments[0].move).to.be.false
  })
})
