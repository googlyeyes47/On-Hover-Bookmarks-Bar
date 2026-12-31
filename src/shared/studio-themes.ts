import type { StudioThemeMode } from "./types";

export interface StudioThemeOption {
  id: StudioThemeMode;
  label: string;
  tagline: string;
  title: string;
  bg: string;
  rail: string;
  surface: string;
  border: string;
  muted: string;
  accent: string;
}

export const STUDIO_THEME_OPTIONS: readonly StudioThemeOption[] = [
  {
    id: "warm-obsidian",
    label: "Warm Obsidian",
    tagline: "Warm dark obsidian",
    title: "Warm Obsidian — Deep warm dark surfaces with amber accents",
    bg: "#141210",
    rail: "#191613",
    surface: "#1f1b18",
    border: "#352e27",
    muted: "#aba093",
    accent: "#d49b54",
  },
  {
    id: "warm-paper",
    label: "Warm Paper",
    tagline: "Editorial linen",
    title: "Warm Paper — Editorial warm light surfaces with bronze accents",
    bg: "#f7f4ef",
    rail: "#f0ebe3",
    surface: "#ffffff",
    border: "#ddd5c9",
    muted: "#61584d",
    accent: "#9e5f1b",
  },
  {
    id: "architectural-dark",
    label: "Architectural Dark",
    tagline: "Graphite & cobalt",
    title: "Architectural Dark — Precision graphite dark surfaces with cobalt accents",
    bg: "#111316",
    rail: "#16191d",
    surface: "#1b1f25",
    border: "#2e3540",
    muted: "#99a3b2",
    accent: "#4f8ff7",
  },
  {
    id: "architectural-light",
    label: "Architectural Light",
    tagline: "Crisp neutral light",
    title: "Architectural Light — Crisp neutral light surfaces with cobalt accents",
    bg: "#f6f7f9",
    rail: "#eef0f4",
    surface: "#ffffff",
    border: "#d6dbe3",
    muted: "#555f6e",
    accent: "#1d5fd6",
  },
  {
    id: "browser",
    label: "Match Browser",
    tagline: "Matches browser theme",
    title: "Match Browser — Harmonize Settings surfaces with your active browser theme",
    bg: "#232830",
    rail: "#d2d6dc",
    surface: "#ffffff",
    border: "#5d6878",
    muted: "#9aa5b4",
    accent: "#4f8ff7",
  },
  {
    id: "auto",
    label: "Match OS",
    tagline: "Matches OS Light / Dark",
    title: "Match OS — Automatically follow your operating system dark or light appearance",
    bg: "#141210",
    rail: "#f0ebe3",
    surface: "#ffffff",
    border: "#685b4e",
    muted: "#aba093",
    accent: "#d49b54",
  },
];
