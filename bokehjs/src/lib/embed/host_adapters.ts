import type {HostThemeBindingOptions} from "./host_theme"

const mui: HostThemeBindingOptions = {
  inherit_font: true,
  variables: {
    surface: "--mui-palette-background-paper",
    "raised-surface": "--mui-palette-background-default",
    text: "--mui-palette-text-primary",
    "muted-text": "--mui-palette-text-secondary",
    "disabled-text": "--mui-palette-text-disabled",
    border: "--mui-palette-divider",
    grid: "--mui-palette-divider",
    accent: "--mui-palette-primary-main",
    "accent-text": "--mui-palette-primary-contrastText",
    "accent-hover": "--mui-palette-primary-dark",
    focus: "--mui-palette-primary-main",
    "focus-halo": "--mui-palette-primary-main",
    hover: "--mui-palette-action-hover",
    "active-surface": "--mui-palette-action-selected",
    "active-text": "--mui-palette-text-primary",
    "muted-surface": "--mui-palette-action-hover",
    "disabled-surface": "--mui-palette-action-disabledBackground",
    success: "--mui-palette-success-main",
    "success-text": "--mui-palette-success-contrastText",
    warning: "--mui-palette-warning-main",
    "warning-text": "--mui-palette-warning-contrastText",
    error: "--mui-palette-error-main",
    "error-text": "--mui-palette-error-contrastText",
    info: "--mui-palette-info-main",
    "info-text": "--mui-palette-info-contrastText",
    "series-0": "--mui-palette-primary-main",
    "series-1": "--mui-palette-secondary-main",
  },
}

const jupyter: HostThemeBindingOptions = {
  follow_scheme: false,
  variables: {
    surface: "--jp-layout-color1",
    "raised-surface": "--jp-layout-color2",
    text: "--jp-ui-font-color1",
    "muted-text": "--jp-ui-font-color2",
    border: "--jp-border-color1",
    grid: "--jp-border-color2",
    accent: "--jp-brand-color1",
    "accent-text": "--jp-ui-inverse-font-color1",
    focus: "--jp-focus-outline-color",
    "focus-halo": "--jp-brand-color1",
    hover: "--jp-layout-color2",
  },
}

const presets = {mui, jupyter}
export type HostThemePreset = keyof typeof presets

export function host_theme_preset(name: HostThemePreset): HostThemeBindingOptions {
  return presets[name]
}
