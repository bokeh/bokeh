import {expect} from "#framework/assertions"

import type {PathVisitor} from "@bokehjs/core/util/polygon"
import * as hittest from "@bokehjs/core/hittest"

const {PI} = Math

describe("hittest module", () => {

  describe("check_2_segments_intersect", () => {
    const intersect = hittest.check_2_segments_intersect

    it("uses open segments by default", () => {
      expect(intersect(0, 0, 4, 0, 4, -1, 4, 1)).to.be.equal({hit: false, x: 4, y: 0, t: 1, u: 0.5})
    })

    for (const mode of ["open", "closed"] as const) {
      describe(`${mode} segments`, () => {
        it("returns the fraction along each oriented segment", () => {
          expect(intersect(0, 0, 4, 0, 2, -1, 2, 3, mode)).to.be.equal({hit: true, x: 2, y: 0, t: 0.5, u: 0.25})
          expect(intersect(2, 3, 2, -1, 0, 0, 4, 0, mode)).to.be.equal({hit: true, x: 2, y: 0, t: 0.75, u: 0.5})
        })

        for (const t of [0, 0.5, 1]) {
          for (const u of [0, 0.5, 1]) {
            it(`classifies contact at t=${t}, u=${u}`, () => {
              const hit = mode == "closed" || (t == 0.5 && u == 0.5)
              expect(intersect(0, 0, 1, 0, t, -u, t, 1-u, mode)).to.be.equal({hit, x: t, y: 0, t, u})
            })
          }
        }

        for (const t of [-0.5, 1.5]) {
          it(`reports extrapolated fractions at ${t} without a hit`, () => {
            const x = 4*t
            expect(intersect(0, 0, 4, 0, x, -1, x, 1, mode)).to.be.equal({hit: false, x, y: 0, t, u: 0.5})
            expect(intersect(x, -1, x, 1, 0, 0, 4, 0, mode)).to.be.equal({hit: false, x, y: 0, t: 0.5, u: t})
          })
        }

        it("distinguishes a true endpoint from a near miss rounded to 1", () => {
          expect(intersect(-1e6, 0, 0, 0, 0, -1, 0, 1, mode).hit).to.be.equal(mode == "closed")
          expect(intersect(-1e6, 0, 0, 0, 1e-11, -1, 1e-11, 1, mode).hit).to.be.false
          expect(intersect(1e-11, -1, 1e-11, 1, -1e6, 0, 0, 0, mode).hit).to.be.false
        })

        it("recognizes a decimal endpoint on the other segment in either order", () => {
          const first = intersect(0, 1, 0.3, 0.3, 0.1, 0.1, 0.9, 0.9, mode)
          const second = intersect(0.1, 0.1, 0.9, 0.9, 0, 1, 0.3, 0.3, mode)
          expect([first.t, first.hit]).to.be.equal([1, mode == "closed"])
          expect([second.u, second.hit]).to.be.equal([1, mode == "closed"])
        })

        for (const [kind, segments] of [
          ["parallel", [0, 0, 4, 0, 0, 1, 4, 1]],
          ["collinear", [0, 0, 4, 0, 2, 0, 6, 0]],
          ["collinear decimal", [0.1, 0, 0.5, 0.4, 0.2, 0.1, 0.5, 0.4]],
          ["degenerate first", [0, 0, 0, 0, 0, 0, 1, 1]],
          ["degenerate second", [0, 0, 1, 1, 0, 0, 0, 0]],
        ] satisfies [string, [number, number, number, number, number, number, number, number]][]) {
          it(`returns nulls for ${kind} segments`, () => {
            expect(intersect(...segments, mode)).to.be.equal({hit: false, x: null, y: null, t: null, u: null})
          })
        }
      })
    }
  })

  for (const [sx0, sy0, sx1, sy1] of [[0, 0, 10, 10], [10, 10, 0, 0]]) {
    const rect = {type: "rect", sx0, sy0, sx1, sy1} as const
    describe(`rectangle tests with corners (${sx0}, ${sy0}), (${sx1}, ${sy1})`, () => {
      it("should include interior points and boundary points, and reject exterior points", () => {
        for (const point of [{x: 5, y: 5}, {x: 0, y: 5}, {x: 10, y: 10}]) {
          expect(hittest.point_in_rect(point, rect)).to.be.true
        }
        for (const point of [{x: -1, y: 5}, {x: 5, y: 11}]) {
          expect(hittest.point_in_rect(point, rect)).to.be.false
        }
      })

      it("should detect crossing, contained, and disjoint segments", () => {
        expect(hittest.segment_intersects_rect({x: -5, y: 5}, {x: 15, y: 5}, rect)).to.be.true
        expect(hittest.segment_intersects_rect({x: 2, y: 2}, {x: 8, y: 8}, rect)).to.be.true
        expect(hittest.segment_intersects_rect({x: -5, y: 15}, {x: 15, y: 15}, rect)).to.be.false
      })

      it("should include corner crossings and tangencies", () => {
        expect(hittest.segment_intersects_rect({x: -5, y: -5}, {x: 15, y: 15}, rect)).to.be.true
        expect(hittest.segment_intersects_rect({x: -5, y: 5}, {x: 5, y: -5}, rect)).to.be.true
        expect(hittest.segment_intersects_rect({x: -5, y: 0}, {x: 15, y: 0}, rect)).to.be.true
      })

      it("should handle zero-length segments inside and outside the rectangle", () => {
        expect(hittest.segment_intersects_rect({x: 5, y: 5}, {x: 5, y: 5}, rect)).to.be.true
        expect(hittest.segment_intersects_rect({x: 15, y: 15}, {x: 15, y: 15}, rect)).to.be.false
      })
    })
  }

  describe("point_in_poly", () => {
    it("should return false if (x,y) point is outside a polygon", () => {
      expect(hittest.point_in_poly(1.01, 4, [1, 2, 2, 1], [4, 5, 8, 9])).to.be.false
    })

    it("should return true if (x,y) point is inside a polygon", () => {
      expect(hittest.point_in_poly(1.5, 5, [1, 2, 2, 1], [4, 5, 8, 9])).to.be.true
    })

    it("should return false if (x,y) point is on the edge of a polygon", () => {
      expect(hittest.point_in_poly(1, 4, [1, 2, 2, 1], [4, 5, 8, 9])).to.be.false
    })

  })

  describe("point_in_ellipse", () => {
    it("should return false if (x,y) point is outside an ellipse", () => {
      expect(hittest.point_in_ellipse(2.1, 1, 0, 1.5, 1, 1, 1)).to.be.false
    })

    it("should return true if (x,y) point is inside an ellipse", () => {
      expect(hittest.point_in_ellipse(2, 1, 0, 1.5, 1, 1, 1)).to.be.true
      expect(hittest.point_in_ellipse(2, 1, PI/4, 1.5, 1, 1, 1)).to.be.true
    })

    it("should return false if (x,y) point is on the edge of an ellipse", () => {
      expect(hittest.point_in_ellipse(2, 3, 0, 2, 4, 1, 1)).to.be.false
    })
  })

  describe("dist_2_pts", () => {
    it("should compute the squared L2 distance for two points", () => {
      // identical points
      expect(hittest.dist_2_pts({x: 0, y: 0}, {x: 0, y: 0})).to.be.equal(0)
      expect(hittest.dist_2_pts({x: 1, y: 1}, {x: 1, y: 1})).to.be.equal(0)
      expect(hittest.dist_2_pts({x: -1, y: 10}, {x: -1, y: 10})).to.be.equal(0)

      // x-dir separation
      expect(hittest.dist_2_pts({x: 1, y: 1}, {x: 5, y: 1})).to.be.equal(16)
      expect(hittest.dist_2_pts({x: 5, y: 1}, {x: 1, y: 1})).to.be.equal(16)

      // y-dir separation
      expect(hittest.dist_2_pts({x: 1, y: 1}, {x: 1, y: 5})).to.be.equal(16)
      expect(hittest.dist_2_pts({x: 1, y: 5}, {x: 1, y: 1})).to.be.equal(16)

      // arbitrary separation
      expect(hittest.dist_2_pts({x: -1, y: 1}, {x: 2, y: 3})).to.be.equal(13)
      expect(hittest.dist_2_pts({x: 2, y: 3}, {x: -1, y: 1})).to.be.equal(13)
    })
  })

  describe("vertex_overlap", () => {
    it("should return false if no vertices overlap", () => {
      expect(hittest.vertex_overlap([1, 2, 2, 1], [1, 1, 2, 2], [4, 5, 5, 4], [1, 1, 2, 2])).to.be.false
    })
    it("should return true if one vertex overlaps", () => {
      expect(hittest.vertex_overlap([1, 4, 4, 1], [1, 1, 4, 4], [2, 5, 5, 2], [2, 2, 5, 5])).to.be.true
      expect(hittest.vertex_overlap([2, 5, 5, 2], [2, 2, 5, 5], [1, 4, 4, 1], [1, 1, 4, 4])).to.be.true
    })
    it("should return true if all vertices overlap", () => {
      expect(hittest.vertex_overlap([1, 4, 4, 1], [1, 1, 4, 4], [2, 3, 3, 2], [2, 2, 3, 3])).to.be.true
      expect(hittest.vertex_overlap([2, 3, 3, 2], [2, 2, 3, 3], [1, 4, 4, 1], [1, 1, 4, 4])).to.be.true
    })
  })

  describe("edge_intersection", () => {
    it("should return false if no edges intersect", () => {
      expect(hittest.edge_intersection([1, 2, 2, 1], [1, 1, 2, 2], [4, 5, 5, 4], [1, 1, 2, 2])).to.be.false
      expect(hittest.edge_intersection([4, 5, 5, 4], [1, 1, 2, 2], [1, 2, 2, 1], [1, 1, 2, 2])).to.be.false
    })
    it("should return true if any edges intersect", () => {
      expect(hittest.edge_intersection([1, 4, 4, 1], [1, 1, 4, 4], [2, 5, 5, 2], [2, 2, 5, 5])).to.be.true
      expect(hittest.edge_intersection([1, 4, 4, 1], [1, 1, 4, 4], [2, -5, -5, 2], [2, 2, -5, -5])).to.be.true
    })
  })

})

describe("range-aware polygon vertex hits", () => {
  const area = {type: "poly" as const, sx: [0, 2, 2, 0], sy: [0, 0, 2, 2]}

  for (const greedy of [false, true]) {
    it(`uses only the requested path range with greedy=${greedy}`, () => {
      const paths = (_i: number, visit: PathVisitor) => visit([99, 1, 99], [99, 1, 99], 1, 2)
      expect(hittest.hit_test_polygon_vertices([0], {...area, greedy}, paths)).to.be.equal([0])
    })

    it(`stops visiting paths once a hit is decided with greedy=${greedy}`, () => {
      const x = greedy ? 1 : 99
      const paths = (_i: number, visit: PathVisitor) => {
        if (!visit([x], [x], 0, 1)) {
          return false
        }
        throw new Error("visited another path after deciding the hit")
      }
      expect(hittest.hit_test_polygon_vertices([0], {...area, greedy}, paths)).to.be.equal(greedy ? [0] : [])
    })

    it(`rejects features without finite vertices with greedy=${greedy}`, () => {
      const paths = (_i: number, visit: PathVisitor) => visit([NaN], [1], 0, 1)
      expect(hittest.hit_test_polygon_vertices([0], {...area, greedy}, paths)).to.be.equal([])
    })
  }
})
