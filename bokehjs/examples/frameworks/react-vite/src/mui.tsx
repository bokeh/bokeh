import {useEffect, useRef} from "react"
import {createRoot} from "react-dom/client"
import {
  Box, Container, CssBaseline, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow,
  ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material"
import {createTheme, ThemeProvider, useColorScheme} from "@mui/material/styles"
import {Document, FixedTicker, Label, Plotting, Span, mount} from "@bokeh/bokehjs"
import {Markdown, Toggle} from "@bokeh/bokehjs/widgets"

const theme = createTheme({
  cssVariables: {colorSchemeSelector: "class"},
  shape: {borderRadius: 8},
  typography: {fontFamily: "system-ui, sans-serif"},
  colorSchemes: {
    light: {
      palette: {
        background: {default: "#edf2f8", paper: "#fbfdff"},
        text: {primary: "#152339", secondary: "#4d607b"},
        primary: {main: "#2157bb"}, secondary: {main: "#a44e19"}, divider: "#d6e0ed",
        action: {selected: "#dce7fb"},
        success: {main: "#e1f4e9", contrastText: "#1b5338"},
        warning: {main: "#fff0d5", contrastText: "#663e11"},
        error: {main: "#fde7eb", contrastText: "#85293d"},
        info: {main: "#e6efff", contrastText: "#294d80"},
      },
    },
    dark: {
      palette: {
        background: {default: "#101827", paper: "#182438"},
        text: {primary: "#ecf2fc", secondary: "#a8b9d2"},
        primary: {main: "#9bb8ff"}, secondary: {main: "#f7b772"}, divider: "#34455e",
        action: {selected: "#2c426a"},
        success: {main: "#23483d", contrastText: "#bdf1d2"},
        warning: {main: "#4b3624", contrastText: "#ffdb9c"},
        error: {main: "#502e3e", contrastText: "#ffc6d1"},
        info: {main: "#263f61", contrastText: "#c7e1ff"},
      },
    },
  },
})

const weeks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const shipped = [306, 329, 318, 355, 348, 392, 388, 414, 398, 432, 449, 462]
const forecast = [320, 325, 331, 338, 346, 355, 363, 373, 384, 398, 407, 420]
const review_threshold = 450
const sites = [
  {name: "Chicago", shipments: 1964, on_time: 96.8},
  {name: "Reno", shipments: 1649, on_time: 98.2},
  {name: "Atlanta", shipments: 978, on_time: 97.1},
]
const updates = [
  {kind: "TIP", text: "Reno cleared its outbound backlog."},
  {kind: "WARNING", text: "Chicago is below the 97% on-time target."},
  {kind: "CAUTION", text: "A carrier feed missed its last sync."},
  {kind: "NOTE", text: "Monday’s forecast is ready to review."},
]
const count = new Intl.NumberFormat("en-US")
const total = sites.reduce((sum, site) => sum + site.shipments, 0)
const on_time = sites.reduce((sum, site) => sum + site.shipments*site.on_time, 0)/total

function Dashboard() {
  const throughput_target = useRef<HTMLDivElement>(null)
  const sites_target = useRef<HTMLDivElement>(null)
  const forecast_target = useRef<HTMLDivElement>(null)
  const updates_target = useRef<HTMLDivElement>(null)
  const {mode, setMode} = useColorScheme()

  useEffect(() => {
    const throughput = Plotting.figure({
      name: "weekly-throughput", sizing_mode: "stretch_width", height: 250, toolbar_location: null,
      x_range: [0.7, 12.4], y_range: [270, 495],
    })
    throughput.xaxis.ticker = FixedTicker.create({ticks: [1, 3, 5, 7, 9, 11]})
    throughput.xaxis.major_label_overrides = new Map([
      [1, "Apr 7"], [3, "Apr 21"], [5, "May 5"], [7, "May 19"], [9, "Jun 2"], [11, "Jun 16"],
    ])
    throughput.yaxis.ticker = FixedTicker.create({ticks: [300, 350, 400, 450]})
    throughput.xgrid.visible = false
    throughput.line(weeks, shipped, {name: "shipped-series", line_width: 3})
    const forecast_line = throughput.line(weeks, forecast, {name: "forecast-series", line_dash: "dashed", line_width: 2.5})
    const warning_text = "var(--bk-host-theme-warning-text, var(--bk-theme-warning-text))"
    throughput.add_layout(Span.create({
      name: "capacity-threshold", location: review_threshold, dimension: "width", line_dash: "dotdash", line_width: 1.5,
      css_variables: {"--bk-line-color": warning_text},
    }))
    throughput.add_layout(Label.create({
      name: "capacity-note", x: 10, x_units: "screen", y: review_threshold, y_offset: 5,
      text: `Capacity review at ${review_threshold}`, text_baseline: "bottom", text_font_size: "12px",
      text_font_style: "bold", padding: 4, border_radius: 3,
      css_variables: {
        "--bk-text-color": warning_text,
        "--bk-background-fill-color": "var(--bk-host-theme-warning, var(--bk-theme-warning))",
      },
    }))

    const site_volume = Plotting.figure({
      name: "site-volume", sizing_mode: "stretch_width", height: 250, toolbar_location: null,
      y_range: sites.map((site) => site.name).reverse(), x_range: [0, 2200],
    })
    site_volume.xaxis.ticker = FixedTicker.create({ticks: [0, 500, 1000, 1500, 2000]})
    site_volume.ygrid.visible = false
    site_volume.hbar({
      name: "site-series", y: sites.map((site) => site.name), height: 0.47,
      right: sites.map((site) => site.shipments), line_color: null,
    })

    const button = Toggle.create({name: "forecast-toggle", label: "Forecast", active: true, margin: 0})
    button.properties.active.change.connect(() => {
      forecast_line.visible = button.active
    })
    const callouts = Markdown.create({
      name: "fulfillment-updates", margin: 0, sizing_mode: "stretch_width",
      text: updates.map(({kind, text}) => `> [!${kind}]\n> ${text}`).join("\n\n"),
      styles: {"background-color": "transparent"},
      stylesheets: [`
        .bk-admonition {display: flex; align-items: baseline; gap: 1em; margin: 0; border-radius: 4px;}
        .bk-admonition + .bk-admonition {margin-top: 0.5em;}
        .bk-admonition p {margin: 0;}
        .bk-admonition-title {min-width: 4.25em;}
      `],
    })
    const doc = new Document({roots: [throughput, site_volume, button, callouts], theme: "caliber"})
    const targets = {
      [throughput.id]: throughput_target.current!,
      [site_volume.id]: sites_target.current!,
      [button.id]: forecast_target.current!,
      [callouts.id]: updates_target.current!,
    }
    const mounted = mount(doc, targets, {host_theme: "mui"})
    return () => {
      void mounted.dispose().finally(() => doc.destroy())
    }
  }, [])

  return (
    <>
      <Box component="header" sx={{bgcolor: "background.paper", borderBottom: 1, borderColor: "divider"}}>
        <Container maxWidth="xl">
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} sx={{minHeight: 72}}>
            <Typography variant="h6" component="p" fontWeight={700}>Atlas Logistics</Typography>
            <ToggleButtonGroup aria-label="Page appearance" value={mode} exclusive size="small"
              onChange={(_, scheme: "light" | "dark" | null) => {
                if (scheme != null) {
                  setMode(scheme)
                }
              }}>
              <ToggleButton value="light">Light</ToggleButton>
              <ToggleButton value="dark">Dark</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Container>
      </Box>

      <Container component="main" maxWidth="xl" sx={{py: {xs: 3, md: 4}}}>
        <Stack direction={{xs: "column", sm: "row"}} justifyContent="space-between" gap={1} sx={{mb: 3}}>
          <Box>
            <Typography variant="h4" component="h1" fontWeight={730}>Fulfillment overview</Typography>
            <Typography color="text.secondary" sx={{mt: 0.5}}>Shipping volume and delivery performance across three distribution sites.</Typography>
          </Box>
          <Typography color="text.secondary" sx={{alignSelf: {sm: "end"}}}>Apr 7 – Jun 23, 2025</Typography>
        </Stack>

        <Box sx={{display: "grid", gap: 2, gridTemplateColumns: {xs: "1fr", sm: "repeat(3, minmax(0, 1fr))"}, mb: 2}}>
          {[
            ["Shipments", count.format(total), `${shipped.at(-1)} in the latest week`],
            ["On-time delivery", `${on_time.toFixed(1)}%`, "Target 97.0%"],
            ["Distribution sites", sites.length, "Chicago, Reno and Atlanta"],
          ].map(([label, value, detail]) => (
            <Paper key={label} variant="outlined" sx={{p: 2.5}}>
              <Typography color="text.secondary" fontWeight={550}>{label}</Typography>
              <Typography variant="h4" component="p" fontWeight={720} sx={{my: 0.5}}>{value}</Typography>
              <Typography variant="body2" color="text.secondary">{detail}</Typography>
            </Paper>
          ))}
        </Box>

        <Box sx={{display: "grid", gap: 2, gridTemplateColumns: {xs: "1fr", md: "minmax(0, 1.55fr) minmax(0, 1fr)"}, mb: 2}}>
          <Paper component="section" variant="outlined" aria-labelledby="throughput-heading" sx={{p: 2.5}}>
            <Stack direction="row" alignItems="start" justifyContent="space-between" gap={1.5}>
              <Box>
                <Typography id="throughput-heading" variant="h6" component="h2" fontWeight={700}>Weekly shipments</Typography>
                <Typography variant="body2" color="text.secondary">Actual volume against forecast</Typography>
              </Box>
              <Box ref={forecast_target} id="forecast-control" />
            </Stack>
            <Stack direction="row" alignItems="center" gap={2.5} sx={{mt: 1.5}}>
              <Stack direction="row" alignItems="center" gap={0.75}>
                <Box aria-hidden sx={{width: 20, borderTop: "3px solid", borderColor: "primary.main"}} />
                <Typography variant="body2">Shipped</Typography>
              </Stack>
              <Stack direction="row" alignItems="center" gap={0.75}>
                <Box aria-hidden sx={{width: 20, borderTop: "2px dashed", borderColor: "secondary.main"}} />
                <Typography variant="body2">Forecast</Typography>
              </Stack>
            </Stack>
            <Box ref={throughput_target} id="weekly-chart" sx={{mt: 0.5}} />
          </Paper>

          <Paper component="section" variant="outlined" aria-labelledby="sites-heading" sx={{p: 2.5}}>
            <Typography id="sites-heading" variant="h6" component="h2" fontWeight={700}>Volume by site</Typography>
            <Typography variant="body2" color="text.secondary">Total shipments in the reporting period</Typography>
            <Box ref={sites_target} id="sites-chart" sx={{mt: {xs: 1, md: 4.5}}} />
          </Paper>
        </Box>

        <Box sx={{display: "grid", gap: 2, gridTemplateColumns: {xs: "1fr", md: "minmax(0, 1.55fr) minmax(0, 1fr)"}}}>
          <Paper component="section" variant="outlined" aria-labelledby="detail-heading" sx={{px: 2.5, pt: 2, pb: 0.5}}>
            <Typography id="detail-heading" variant="h6" component="h2" fontWeight={700}>Site performance</Typography>
            <Table size="small" aria-labelledby="detail-heading">
              <TableHead>
                <TableRow>
                  <TableCell>Site</TableCell>
                  <TableCell align="right">Shipments</TableCell>
                  <TableCell align="right">On time</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sites.map((site) => (
                  <TableRow key={site.name} sx={{"&:last-child > *": {border: 0}}}>
                    <TableCell component="th" scope="row">{site.name}</TableCell>
                    <TableCell align="right">{count.format(site.shipments)}</TableCell>
                    <TableCell align="right">{site.on_time.toFixed(1)}%</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
          <Paper component="section" variant="outlined" aria-labelledby="updates-heading" sx={{px: 2.5, pt: 2, pb: 1.5}}>
            <Typography id="updates-heading" variant="h6" component="h2" fontWeight={700}>Fulfillment updates</Typography>
            <Box ref={updates_target} sx={{mt: 1}} />
          </Paper>
        </Box>
      </Container>
    </>
  )
}

createRoot(document.getElementById("app")!).render(
  <ThemeProvider theme={theme} defaultMode="light">
    <CssBaseline />
    <Dashboard />
  </ThemeProvider>,
)
