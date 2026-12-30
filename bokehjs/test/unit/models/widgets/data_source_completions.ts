import {expect} from "#framework/assertions"

import {DataSourceCompletions} from "@bokehjs/models/widgets"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"

describe("DataSourceCompletions", () => {
  it("should provide distinct values of a column in the order of their first occurrence", () => {
    const source = ColumnDataSource.create({data: {city: ["Kraków", "Łódź", "Kraków", "Gdańsk", "Łódź"]}})
    const provider = DataSourceCompletions.create({source, column: "city"})
    expect([...provider.provide()]).to.be.equal(["Kraków", "Łódź", "Gdańsk"])
  })

  it("should convert values to strings and exclude missing values and empty strings", () => {
    const source = ColumnDataSource.create({data: {value: [1, null, 2.5, NaN, "", "a", 1]}})
    const provider = DataSourceCompletions.create({source, column: "value"})
    expect([...provider.provide()]).to.be.equal(["1", "2.5", "a"])
  })

  it("should provide no completions for a missing column", () => {
    const source = ColumnDataSource.create({data: {city: ["Kraków"]}})
    const provider = DataSourceCompletions.create({source, column: "town"})
    expect([...provider.provide()]).to.be.equal([])
  })

  it("should follow changes of the data source", () => {
    const source = ColumnDataSource.create({data: {city: ["Kraków"]}})
    const provider = DataSourceCompletions.create({source, column: "city"})
    source.stream({city: ["Gdańsk"]})
    expect([...provider.provide()]).to.be.equal(["Kraków", "Gdańsk"])
    source.patch({city: [[0, "Łódź"]]})
    expect([...provider.provide()]).to.be.equal(["Łódź", "Gdańsk"])
    source.data = {city: ["Toruń"]}
    expect([...provider.provide()]).to.be.equal(["Toruń"])
  })
})
