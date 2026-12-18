export * from "#framework/framework"

import {set_ready} from "#framework/framework"
import {defer, paint} from "@bokehjs/core/util/defer"
set_ready(async () => {
  await paint()
  await defer()
  await defer()
})

import "./auto_index"
