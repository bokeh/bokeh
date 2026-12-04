import {JupyterFrontEnd, JupyterFrontEndPlugin} from "@jupyterlab/application"
import {IThemeManager} from "@jupyterlab/apputils"

import {installExportInterceptor} from "./export"
import {NotebookExtension} from "./notebook"
import type {WatchAppearance} from "./runtime"

export const extension: JupyterFrontEndPlugin<void> = {
  id: "@bokeh/bokeh-jupyter:renderer",
  autoStart: true,
  optional: [IThemeManager],
  activate: (app: JupyterFrontEnd, themes: IThemeManager | null) => {
    const watchAppearance: WatchAppearance | undefined = themes == null ? undefined : (update) => {
      let frame: number | null = null
      const updateScheme = () => {
        const {theme} = themes
        if (theme == null) {
          update({})
        } else {
          const color_scheme = themes.isLight(theme) ? "light" : "dark"
          const contrast = /\bhigh[ -]contrast\b/i.test(theme) ? "high" : undefined
          update({color_scheme, contrast})
        }
      }
      const onThemeChanged = () => {
        if (frame != null) cancelAnimationFrame(frame)
        // JupyterLab hides the application during the theme change and shows
        // it on the next frame. Apply the scheme after the output is visible.
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            frame = null
            updateScheme()
          })
        })
      }
      updateScheme()
      themes.themeChanged.connect(onThemeChanged)
      return () => {
        themes.themeChanged.disconnect(onThemeChanged)
        if (frame != null) cancelAnimationFrame(frame)
      }
    }
    const notebooks = new NotebookExtension(app.serviceManager.contents, watchAppearance)
    app.docRegistry.addWidgetExtension("Notebook", notebooks)
    installExportInterceptor(app, notebooks)
  },
}
