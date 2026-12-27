import type {
  BrowserThemePresetId,
  Settings,
  ThemeEffectOption,
  ThemeEffectPrimitive,
} from "./types";

const SVG_NS = "http://www.w3.org/2000/svg";

export const MAX_EFFECTS_PER_THEME = 5;

function fx(
  id: string,
  name: string,
  tagline: string,
  primitive: ThemeEffectPrimitive,
  tint: string,
  secondaryTint: string,
  animatedDesc: string,
  staticDesc: string,
  defaultOn?: boolean,
): ThemeEffectOption {
  return {
    id,
    name,
    tagline,
    primitive,
    tint,
    secondaryTint,
    animatedDesc,
    staticDesc,
    ...(defaultOn ? { defaultOn: true } : {}),
  };
}

/**
 * Curated 5-effect catalog for every single Hover Bar theme (22 themes × 5 = 110 options).
 * Every effect supports both a GPU-composited Animated mode and a bespoke Static (non-animated) composition.
 */
export const THEME_EFFECTS_BY_PRESET: Record<BrowserThemePresetId, readonly ThemeEffectOption[]> = {
  // ── 4 Seasons ──────────────────────────────────────────────────────────────
  "winter-frost": [
    fx(
      "winter-snowflakes",
      "Snowflakes",
      "Crystalline 6-point ice stars",
      "snowflakes",
      "#4f91cf",
      "#ffffff",
      "Gentle drifting snowfall across the glass bar",
      "Crisp poised crystalline snowflakes across the bar",
      true,
    ),
    fx(
      "winter-frost",
      "Frosted Rim",
      "Fern-like crystalline corner frost",
      "frost",
      "#7db5e8",
      "#ffffff",
      "Softly shimmering arctic frost crystals along bar corners",
      "Sculpted static frost filigree framing the bar corners",
      true,
    ),
    fx(
      "winter-aurora",
      "Arctic Aurora",
      "Polar cyan-violet skylight ribbon",
      "aurora",
      "#29b6d8",
      "#7b74f2",
      "Slowly undulating northern lights curtain",
      "Luminous polar aurora wash across the upper bar",
    ),
    fx(
      "winter-icicles",
      "Ice Crystal Glint",
      "Prismatic glacial top edge prisms",
      "icicles",
      "#5aa3e0",
      "#e8f5ff",
      "Sparkling faceted ice crystal glints along the upper rim",
      "Crystalline geometric icicle facets along the top edge",
    ),
    fx(
      "winter-snowdrift",
      "Powder Mist",
      "Luminous polar snow haze",
      "snowdrift",
      "#ffffff",
      "#b7daf8",
      "Softly drifting alpine snow mist along the lower bar",
      "Serene frosted snowbank mist along the bar base",
    ),
  ],

  "spring-blossom": [
    fx(
      "spring-petals",
      "Sakura Petals",
      "Delicate cherry-blossom drift",
      "petals",
      "#df6f94",
      "#f7b7cd",
      "Gracefully fluttering sakura petals gliding across the bar",
      "Art-directed resting cherry blossom petals scattered lightly",
      true,
    ),
    fx(
      "spring-sunbeams",
      "Spring Sunbeams",
      "Slanted morning blossom light",
      "sunbeams",
      "#f7c68c",
      "#fff4e2",
      "Warm morning sun shafts swaying softly across the surface",
      "Crisp angled morning light rays illuminating the glass",
      true,
    ),
    fx(
      "spring-dew",
      "Morning Dew",
      "Glistening garden dewdrop beads",
      "dew",
      "#6ca88a",
      "#ffffff",
      "Softly catching light across translucent morning dewdrops",
      "Still crystal-clear dewdrop beads resting on the bar",
    ),
    fx(
      "spring-pollen",
      "Meadow Motes",
      "Floating sunlit pastel bokeh",
      "pollen",
      "#e99a74",
      "#f6c3d4",
      "Warm sunlit botanical dust motes gently rising",
      "Delicate suspended golden-rose bokeh accents",
    ),
    fx(
      "spring-breeze",
      "Blossom Breeze",
      "Pastel rose & sage air ribbon",
      "breeze",
      "#e48fa9",
      "#7eb89b",
      "Silky pastel spring breeze sweeping across the bar",
      "Soft rose-and-sage atmospheric gradient veil",
    ),
  ],

  "summer-solstice": [
    fx(
      "summer-sunbeams",
      "Solstice Rays",
      "Warm golden coastal light shafts",
      "sunbeams",
      "#e89e2e",
      "#fff1c9",
      "Radiant warm sun shafts gliding slowly across travertine",
      "Sculpted golden-hour coastal sun rays",
      true,
    ),
    fx(
      "summer-caustics",
      "Water Caustics",
      "Sunlit turquoise pool refractions",
      "caustics",
      "#1da6b8",
      "#7be0eb",
      "Gently undulating Mediterranean water caustic rings",
      "Crisp geometric aqua pool-light refraction lines",
      true,
    ),
    fx(
      "summer-shimmer",
      "Heat Shimmer",
      "Luminous amber horizon glow",
      "shimmer",
      "#f2a73b",
      "#ffd996",
      "Subtle golden mirage wave pulsing across the surface",
      "Warm sunlit horizon luminosity band",
    ),
    fx(
      "summer-fireflies",
      "Twilight Fireflies",
      "Warm golden dusk lantern orbs",
      "fireflies",
      "#e58e1a",
      "#ffe28a",
      "Softly bobbing summer twilight firefly pinpoints",
      "Poised warm amber firefly light flecks",
    ),
    fx(
      "summer-horizon",
      "Coastal Breeze",
      "Airy sea-mist travertine wash",
      "breeze",
      "#36b3c2",
      "#f3b963",
      "Gentle coastal sea-breeze shimmer gliding across the bar",
      "Sun-washed turquoise and sand horizon mist",
    ),
  ],

  "autumn-ember": [
    fx(
      "fall-leaves",
      "Maple Leaves",
      "Silhouetted autumn foliage",
      "leaves",
      "#e88838",
      "#c94d2c",
      "Autumn maple leaves lazily tumbling across warm cedar",
      "Crisp pressed maple leaf silhouettes nestled across the bar",
      true,
    ),
    fx(
      "fall-embers",
      "Hearth Embers",
      "Rising copper-gold sparks",
      "embers",
      "#ff9c3b",
      "#ffd27d",
      "Warm glowing hearth embers drifting upward gently",
      "Luminous copper-gold ember pinpoints suspended in twilight",
      true,
    ),
    fx(
      "fall-sunbeams",
      "Golden Hour",
      "Low amber orchard sun shafts",
      "sunbeams",
      "#e89a42",
      "#ffcf87",
      "Late-afternoon golden shafts softly breathing",
      "Warm slanted October sunset light bands",
    ),
    fx(
      "fall-mist",
      "Harvest Mist",
      "Spiced-amber twilight haze",
      "mist",
      "#c97332",
      "#5a3420",
      "Velvety autumn evening mist drifting softly",
      "Rich spiced-amber atmospheric edge haze",
    ),
    fx(
      "fall-bokeh",
      "Lantern Bokeh",
      "Warm harvest lantern orbs",
      "bokeh",
      "#f09c48",
      "#ffcf7a",
      "Softly glowing amber orchard lantern circles",
      "Dreamy out-of-focus warm copper bokeh lights",
    ),
  ],

  // ── 3 Curated Dark Themes ─────────────────────────────────────────────────
  "dark-brushed-metal": [
    fx(
      "dmetal-sheen",
      "Anisotropic Sweep",
      "Studio light gliding over grain",
      "metal-sheen",
      "#d8e2ee",
      "#6f7e91",
      "Slow precision studio reflection sweeping along brushed steel",
      "Crisp angled dual-peak metallic studio highlight",
      true,
    ),
    fx(
      "dmetal-chamfer",
      "Chamfer Glint",
      "CNC diamond-cut edge sparkle",
      "chamfer",
      "#eef5ff",
      "#94a6bd",
      "Precision specular glint tracing the milled top chamfer",
      "Razor-sharp titanium top-edge light catch",
      true,
    ),
    fx(
      "dmetal-sparks",
      "Titanium Micro-Flecks",
      "Fine cool alloy metallic specks",
      "sparks",
      "#c6d6ea",
      "#7a8da6",
      "Subtle shimmering silver-titanium micro-flecks",
      "Crisp machined metallic crystalline grain flecks",
    ),
    fx(
      "dmetal-vignette",
      "Studio Vignette",
      "Anodized edge falloff framing",
      "vignette",
      "#0b0e13",
      "#607085",
      "Softly breathing industrial studio perimeter falloff",
      "Sculpted dark-steel studio vignette framing",
    ),
    fx(
      "dmetal-grid",
      "Machined Telemetry",
      "Sub-pixel precision CNC scale",
      "micro-grid",
      "#9bb0c9",
      "#4f5f73",
      "Faint precision hairline calibration shimmer",
      "Ultra-subtle precision dark-alloy hairline grid",
    ),
  ],

  "dark-oled": [
    fx(
      "doled-starfield",
      "Deep Starfield",
      "Pinpoint distant starlight",
      "starfield",
      "#dceaff",
      "#7eb2ff",
      "Whisper-soft twinkling starfield against true OLED black",
      "Crisp pinpoint deep-space starfield constellations",
      true,
    ),
    fx(
      "doled-horizon",
      "Edge Halo",
      "Electric-blue hairline trace",
      "edge-halo",
      "#4f9bff",
      "#8ec2ff",
      "Sleek electric-blue pulse gliding along the OLED rim",
      "Subtle precision sapphire top-edge horizon glow",
    ),
    fx(
      "doled-nebula",
      "Void Nebula",
      "Midnight indigo cosmos veil",
      "nebula",
      "#3a5bdb",
      "#7c4dff",
      "Slowly drifting deep-space indigo nebula veil",
      "Subtle cosmic cobalt-violet cloud depth on black",
    ),
    fx(
      "doled-meteors",
      "Shooting Stars",
      "Sleek diagonal starlight trails",
      "meteors",
      "#b7dcff",
      "#4f9bff",
      "Occasional sleek meteor streaks gliding cleanly across void",
      "Sculpted minimalist diagonal comet light trails",
    ),
    fx(
      "doled-grid",
      "Precision Grid",
      "Obsidian architectural mesh",
      "micro-grid",
      "#5b88c9",
      "#293d5c",
      "Subtle breathing architectural blueprint micro-grid",
      "Hairline stealth obsidian coordinate grid",
    ),
  ],

  "kyoto-obsidian": [
    fx(
      "kyoto-kintsugi",
      "Kintsugi Veins",
      "Brushed-gold lacquer seams",
      "kintsugi",
      "#e8be6b",
      "#fff0c2",
      "Warm gold-leaf kintsugi seams softly catching light",
      "Artisan brushed-gold kintsugi lacquer hairline veins",
      true,
    ),
    fx(
      "kyoto-goldleaf",
      "Gold Leaf Dust",
      "Suspended maki-e gold specks",
      "goldleaf",
      "#f2ca74",
      "#ffebb0",
      "Delicate maki-e gold powder drifting softly in dark lacquer",
      "Fine hand-dusted maki-e champagne gold flecks",
      true,
    ),
    fx(
      "kyoto-lantern",
      "Lantern Glow",
      "Warm temple candlelight bloom",
      "bokeh",
      "#e8a64d",
      "#ffdb96",
      "Gently breathing warm paper-lantern ambient pools",
      "Soft warm Kyoto evening lantern bokeh glow",
    ),
    fx(
      "kyoto-petals",
      "Night Sakura",
      "Champagne-gold twilight petals",
      "petals",
      "#e3b679",
      "#f5d9aa",
      "Moonlit golden sakura petals drifting over black lacquer",
      "Poised champagne-gold blossom silhouettes",
    ),
    fx(
      "kyoto-ripples",
      "Zen Ink Ripples",
      "Tranquil water-garden rings",
      "ripples",
      "#d9b066",
      "#5c7d78",
      "Slowly expanding meditative concentric stone-garden rings",
      "Fine carved concentric zen water-garden arcs",
    ),
  ],

  // ── 3 Curated Daylight Themes ─────────────────────────────────────────────
  "daylight-brushed-metal": [
    fx(
      "lmetal-sheen",
      "Satin Sheen Sweep",
      "Studio light gliding on aluminum",
      "metal-sheen",
      "#ffffff",
      "#94a3b8",
      "Crisp studio highlight sweeping across brushed aluminum grain",
      "Balanced dual-band machined silver reflection",
      true,
    ),
    fx(
      "lmetal-chamfer",
      "Machined Highlight",
      "Diamond-cut bright top specular",
      "chamfer",
      "#ffffff",
      "#cbd5e1",
      "Polished silver glint traveling the precision top bevel",
      "Bright diamond-cut CNC aluminum top highlight",
      true,
    ),
    fx(
      "lmetal-sparkle",
      "Aluminum Glint",
      "Sunlit satin metallic micro-stars",
      "sparkles",
      "#ffffff",
      "#64748b",
      "Delicate crisp metallic specular glints catching daylight",
      "Fine pinpoint silver specular accents",
    ),
    fx(
      "lmetal-reflection",
      "Skyline Reflection",
      "Broad cool-silver horizon sweep",
      "breeze",
      "#ffffff",
      "#7c93ad",
      "Soft daylight studio reflection drifting along the alloy",
      "Clean cool-steel architectural light gradient",
    ),
    fx(
      "lmetal-grid",
      "CNC Micro-Scale",
      "Precision hairline calibration",
      "micro-grid",
      "#5b6b7f",
      "#ffffff",
      "Ultra-subtle shimmer across hairline aluminum divisions",
      "Crisp precision machined ruler micro-grid",
    ),
  ],

  "warm-oled": [
    fx(
      "woled-candle",
      "Candlelight Glow",
      "Gentle amber hearth warmth",
      "shimmer",
      "#e09134",
      "#ffdf9e",
      "Softly breathing warm candlelight luminance",
      "Cozy low-blue amber reading-lamp warmth",
      true,
    ),
    fx(
      "woled-motes",
      "Sunlit Dust Motes",
      "Floating cream-gold specks",
      "pollen",
      "#c9842c",
      "#f7cb79",
      "Calm drifting sunlit motes in warm ivory air",
      "Gentle poised warm amber light specks",
      true,
    ),
    fx(
      "woled-paper",
      "Parchment Fiber",
      "Editorial cotton-paper texture",
      "parchment",
      "#9e794c",
      "#fff8eb",
      "Subtle sunlit shift across warm fine-press paper grain",
      "Tactile artisan archival cotton-paper fiber grain",
    ),
    fx(
      "woled-rays",
      "Amber Window Light",
      "Soft afternoon study rays",
      "sunbeams",
      "#df993e",
      "#fff3d6",
      "Slowly shifting afternoon window light across parchment",
      "Slanted warm library window sunbeams",
    ),
    fx(
      "woled-bokeh",
      "Honey Bokeh",
      "Dreamy warm amber orbs",
      "bokeh",
      "#d98f32",
      "#ffe2a8",
      "Gently floating soft golden bokeh circles",
      "Calm warm honey-toned bokeh light spots",
    ),
  ],

  "botanical-porcelain": [
    fx(
      "sage-leaves",
      "Botanical Leaves",
      "Graceful sage & eucalyptus",
      "leaves",
      "#478262",
      "#8ec2a3",
      "Gentle eucalyptus leaves swaying across celadon glaze",
      "Pressed botanical sage leaf illustrations",
      true,
    ),
    fx(
      "sage-dew",
      "Celadon Dew",
      "Glass water droplets on glaze",
      "dew",
      "#3f7c61",
      "#ffffff",
      "Softly glistening dewdrops on studio stoneware",
      "Crisp translucent dew beads resting on porcelain",
      true,
    ),
    fx(
      "sage-glaze",
      "Kiln Crackle Glaze",
      "Artisan kannyu ceramic veins",
      "crackle",
      "#5d8571",
      "#ffffff",
      "Subtle light catching fine handmade celadon glaze lines",
      "Authentic fine-line Japanese celadon crackle glaze",
    ),
    fx(
      "sage-sunbeams",
      "Conservatory Light",
      "Filtered greenhouse sun shafts",
      "sunbeams",
      "#8ac49e",
      "#f5fff8",
      "Soft botanical conservatory daylight breathing gently",
      "Filtered sunlit glasshouse diagonal light bands",
    ),
    fx(
      "sage-mist",
      "Tea-House Mist",
      "Serene celadon-jade sheen",
      "mist",
      "#6ca889",
      "#ffffff",
      "Calming jade-mist atmospheric wash drifting slowly",
      "Soft glazed celadon ceramic sheen",
    ),
  ],

  // ── 2 Weather Themes ──────────────────────────────────────────────────────
  "rainy-day": [
    fx(
      "rain-streaks",
      "Falling Rain",
      "Crisp angled rainfall streaks",
      "rain-streaks",
      "#8dc4f5",
      "#dceeff",
      "Steady gentle angled rain falling across storm glass",
      "Crisp etched diagonal rainfall streaks",
      true,
    ),
    fx(
      "rain-droplets",
      "Window Droplets",
      "Beaded translucent raindrops",
      "rain-droplets",
      "#9fd0fa",
      "#ffffff",
      "Glistening raindrops slowly trickling down window glass",
      "Beaded translucent rain droplets resting on glass",
      true,
    ),
    fx(
      "rain-ripples",
      "Puddle Ripples",
      "Concentric rain-surface rings",
      "ripples",
      "#7eb8eb",
      "#c5e3ff",
      "Calm expanding concentric raindrop ripples",
      "Delicate poised concentric water-ring arcs",
    ),
    fx(
      "rain-mist",
      "Storm Condensation",
      "Cool frosted glass mist edges",
      "mist",
      "#94b8db",
      "#293b4f",
      "Soft cool rainy-day condensation breathing along edges",
      "Atmospheric foggy window condensation vignette",
    ),
    fx(
      "rain-lightning",
      "Distant Sheet Glow",
      "Subtle storm-cloud luminosity",
      "lightning",
      "#b5dbff",
      "#5e95cf",
      "Occasional understated distant cloud-light flash",
      "Luminous silver-blue storm horizon highlight",
    ),
  ],

  "sunny-day": [
    fx(
      "sunny-rays",
      "Morning Sunbeams",
      "Radiant golden daylight shafts",
      "sunbeams",
      "#f0a824",
      "#fff7d6",
      "Bright warm sunlight rays gently sweeping across sky",
      "Crisp golden morning sun shafts",
      true,
    ),
    fx(
      "sunny-sparkles",
      "Sunlit Sparkles",
      "Crisp 4-point daylight glints",
      "sparkles",
      "#e59819",
      "#ffffff",
      "Joyful twinkling 4-point sunlight sparkles",
      "Crisp diamond-bright daylight star glints",
      true,
    ),
    fx(
      "sunny-clouds",
      "Cirrus Drift",
      "Airy wispy sunlit clouds",
      "clouds",
      "#ffffff",
      "#9ad0f5",
      "Feather-light high cirrus clouds drifting lazily",
      "Sculpted wispy sky-blue and white cirrus ribbons",
    ),
    fx(
      "sunny-flare",
      "Lens Warmth",
      "Golden-hour prismatic bokeh",
      "bokeh",
      "#f2b238",
      "#8ac8f5",
      "Softly floating warm daylight lens-flare circles",
      "Subtle golden-sky optical bokeh discs",
    ),
    fx(
      "sunny-sky",
      "Clear Sky Glow",
      "Cerulean-gold horizon wash",
      "breeze",
      "#57b2eb",
      "#f5c056",
      "Luminous clear-sky radiance gently undulating",
      "Crisp morning sky-blue and sun-gold atmosphere",
    ),
  ],

  // ── 10 Classic & Studio Themes (5 bespoke effects each) ───────────────────
  "brushed-chrome": [
    fx(
      "chrome-sheen",
      "Chrome Sheen Sweep",
      "Anisotropic silver reflection",
      "metal-sheen",
      "#ffffff",
      "#8d99a8",
      "Studio light sweeping cleanly across brushed chrome",
      "Crisp satin chrome dual specular band",
    ),
    fx(
      "chrome-chamfer",
      "Machined Chamfer",
      "Polished top-edge specular",
      "chamfer",
      "#ffffff",
      "#cbd5e1",
      "Bright light catch tracing the machined chrome edge",
      "Crisp milled aluminum top highlight",
    ),
    fx(
      "chrome-sparkles",
      "Silver Glints",
      "Fine metallic light pinpoints",
      "sparkles",
      "#ffffff",
      "#64748b",
      "Subtle metallic specular glints twinkling on chrome",
      "Poised crisp silver glint accents",
    ),
    fx(
      "chrome-grid",
      "Machined Scale",
      "Precision hairline calibration",
      "micro-grid",
      "#5f6e80",
      "#ffffff",
      "Faint shimmering CNC reference micro-grid",
      "Ultra-subtle machined blueprint lines",
    ),
    fx(
      "chrome-mist",
      "Anodized Satin",
      "Soft diffused metallic sheen",
      "breeze",
      "#ffffff",
      "#94a3b8",
      "Gentle horizontal studio reflection breathing",
      "Clean diffused satin metallic wash",
    ),
  ],

  "brushed-titanium": [
    fx(
      "titanium-sheen",
      "Titanium Sweep",
      "Dark alloy anisotropic reflection",
      "metal-sheen",
      "#cfdbe8",
      "#5f6f82",
      "Smooth directional studio sheen across dark titanium",
      "Sculpted dual-band dark gunmetal luster",
    ),
    fx(
      "titanium-chamfer",
      "Bevel Catchlight",
      "Precision milled rim highlight",
      "chamfer",
      "#e2ecf7",
      "#7a8ba1",
      "Sharp titanium edge glint gliding across the top",
      "Crisp CNC titanium chamfer highlight",
    ),
    fx(
      "titanium-sparks",
      "Alloy Micro-Flecks",
      "Fine metallic titanium dust",
      "sparks",
      "#b8cae0",
      "#6e8096",
      "Subtle cool alloy micro-flecks catching studio light",
      "Fine brushed metallic grain sparkles",
    ),
    fx(
      "titanium-vignette",
      "Gunmetal Vignette",
      "Deep industrial perimeter shade",
      "vignette",
      "#0d1016",
      "#5a6b80",
      "Soft breathing perimeter studio vignette",
      "Architectural dark-alloy edge falloff",
    ),
    fx(
      "titanium-grid",
      "Precision Grid",
      "Stealth CNC hairline divisions",
      "micro-grid",
      "#8ca0b8",
      "#3f4d5e",
      "Subtle breathing aerospace telemetry grid",
      "Hairline dark-titanium coordinate mesh",
    ),
  ],

  "classic-light": [
    fx(
      "clight-sheen",
      "Daylight Sheen",
      "Clean studio glass highlight",
      "metal-sheen",
      "#ffffff",
      "#94a3b8",
      "Subtle clean light ribbon gliding across the toolbar",
      "Crisp minimal studio top sheen",
    ),
    fx(
      "clight-sunbeams",
      "Soft Window Rays",
      "Airy neutral daylight shafts",
      "sunbeams",
      "#b8d4f5",
      "#ffffff",
      "Gentle neutral daylight beams swaying softly",
      "Minimalist architectural window light rays",
    ),
    fx(
      "clight-bokeh",
      "Studio Bokeh",
      "Whisper-light glass orbs",
      "bokeh",
      "#7eb1ed",
      "#ffffff",
      "Subtle floating pastel glass light circles",
      "Minimal translucent bokeh spheres",
    ),
    fx(
      "clight-grid",
      "Editorial Grid",
      "Ultra-fine Swiss design grid",
      "micro-grid",
      "#64748b",
      "#ffffff",
      "Subtle breathing Swiss baseline micro-grid",
      "Clean architectural light hairline mesh",
    ),
    fx(
      "clight-sparkles",
      "Crisp Glints",
      "Minimal clean diamond specks",
      "sparkles",
      "#4f8ef7",
      "#ffffff",
      "Tiny understated specular twinkles",
      "Subtle pinpoint clarity glints",
    ),
  ],

  "classic-dark": [
    fx(
      "cdark-sheen",
      "Graphite Sweep",
      "Soft studio light reflection",
      "metal-sheen",
      "#cfd9e8",
      "#4f5b6b",
      "Quiet dark-glass light ribbon gliding smoothly",
      "Balanced minimal graphite sheen",
    ),
    fx(
      "cdark-halo",
      "Edge Horizon",
      "Subtle sapphire top-rim glow",
      "edge-halo",
      "#6ea8ff",
      "#a6c9ff",
      "Gentle Chrome-blue edge highlight sweeping smoothly",
      "Crisp subtle blue hairline horizon trace",
    ),
    fx(
      "cdark-stars",
      "Subtle Starlight",
      "Minimal distant dark-sky specks",
      "starfield",
      "#d4e4ff",
      "#7eaef5",
      "Quiet twinkling dark-mode pinpoints",
      "Minimal calm starry depth flecks",
    ),
    fx(
      "cdark-grid",
      "Dark Blueprint",
      "Hairline studio coordinate grid",
      "micro-grid",
      "#7c93b0",
      "#2d3748",
      "Understated breathing precision mesh",
      "Clean dark-mode architectural micro-grid",
    ),
    fx(
      "cdark-vignette",
      "Velvet Vignette",
      "Soft charcoal edge depth",
      "vignette",
      "#0a0c10",
      "#475569",
      "Calm breathing dark studio perimeter shading",
      "Subtle dark-chrome edge framing",
    ),
  ],

  "nord-frost": [
    fx(
      "nord-aurora",
      "Nordic Aurora",
      "Polar cyan & fjord emerald veil",
      "aurora",
      "#88c0d0",
      "#a3be8c",
      "Serene Arctic aurora gliding across polar slate",
      "Luminous Nord frost aurora gradient",
    ),
    fx(
      "nord-snowflakes",
      "Arctic Flurries",
      "Crisp polar ice crystals",
      "snowflakes",
      "#d8dee9",
      "#88c0d0",
      "Gentle Scandinavian snow flurries drifting down",
      "Poised frost-white 6-point snow stars",
    ),
    fx(
      "nord-frost",
      "Fjord Frost",
      "Glacial crystalline corner rime",
      "frost",
      "#8fbcbb",
      "#eceff4",
      "Softly gleaming Nordic rime frost along corners",
      "Crisp arctic frost crystal framing",
    ),
    fx(
      "nord-stars",
      "Polar Stars",
      "High-latitude winter starlight",
      "starfield",
      "#eceff4",
      "#81a1c1",
      "Quiet arctic winter sky twinkling softly",
      "Clear polar constellation pinpoints",
    ),
    fx(
      "nord-mist",
      "Glacier Mist",
      "Cool Nordic fog veil",
      "mist",
      "#88c0d0",
      "#2e3440",
      "Soft fjord mist drifting lazily across slate",
      "Serene cool polar atmospheric haze",
    ),
  ],

  "forest-pine": [
    fx(
      "forest-fireflies",
      "Forest Fireflies",
      "Soft glowing woodland orbs",
      "fireflies",
      "#9ee08d",
      "#f2e28c",
      "Gentle woodland fireflies floating through deep pine",
      "Warm enchanted forest glow pinpoints",
    ),
    fx(
      "forest-leaves",
      "Evergreen Fronds",
      "Silhouetted botanical foliage",
      "leaves",
      "#6fc492",
      "#a6e0bc",
      "Woodland leaves drifting softly in pine canopy",
      "Crisp pressed evergreen botanical silhouettes",
    ),
    fx(
      "forest-sunbeams",
      "Canopy Shafts",
      "Filtered emerald forest rays",
      "sunbeams",
      "#9de0b3",
      "#e8ffef",
      "Dappled sunlight shafts shifting through pine boughs",
      "Slanted emerald-gold woodland light beams",
    ),
    fx(
      "forest-dew",
      "Pine Dew",
      "Glistening forest mist droplets",
      "dew",
      "#87d4a6",
      "#ffffff",
      "Softly catching light on evergreen dew beads",
      "Crisp woodland dewdrop accents",
    ),
    fx(
      "forest-mist",
      "Alpine Pine Mist",
      "Cool misty mountain canopy",
      "mist",
      "#7cc49b",
      "#182e24",
      "Calm mountain pine mist drifting slowly",
      "Velvety misty forest atmospheric haze",
    ),
  ],

  "cobalt-steel": [
    fx(
      "cobalt-sheen",
      "Alloy Sweep",
      "Anisotropic navy-steel sheen",
      "metal-sheen",
      "#b5d4ff",
      "#476fa8",
      "Sleek directional reflection across brushed cobalt steel",
      "Crisp cobalt-blue brushed alloy highlight",
    ),
    fx(
      "cobalt-chamfer",
      "Steel Chamfer",
      "Precision sapphire rim glint",
      "chamfer",
      "#d4e8ff",
      "#6b9ce0",
      "Sharp metallic glint tracing the cobalt bevel",
      "Razor-sharp navy-steel top catchlight",
    ),
    fx(
      "cobalt-halo",
      "Cobalt Horizon",
      "Electric sapphire edge trace",
      "edge-halo",
      "#5ea2ff",
      "#a8ceff",
      "Precision electric-blue rim pulse gliding smoothly",
      "Luminous sapphire top horizon line",
    ),
    fx(
      "cobalt-sparks",
      "Steel Micro-Sparks",
      "Fine cool metallic pinpoints",
      "sparks",
      "#a6ccff",
      "#5b86c4",
      "Subtle shimmering brushed-steel crystalline specks",
      "Fine cobalt-silver metallic flecks",
    ),
    fx(
      "cobalt-grid",
      "Marine Blueprint",
      "Precision naval hairline grid",
      "micro-grid",
      "#7eabeb",
      "#294670",
      "Understated breathing blueprint coordinate mesh",
      "Crisp marine-steel precision micro-grid",
    ),
  ],

  "warm-sand": [
    fx(
      "sand-sunbeams",
      "Desert Sunbeams",
      "Warm sunlit ochre light rays",
      "sunbeams",
      "#d99d43",
      "#fff4d9",
      "Warm Mediterranean sun rays slowly shifting",
      "Crisp slanted ochre studio sun shafts",
    ),
    fx(
      "sand-pollen",
      "Golden Dust Motes",
      "Sunlit floating linen specks",
      "pollen",
      "#c48a3b",
      "#f2cf94",
      "Calm warm golden dust motes floating in air",
      "Fine warm sunlit mineral dust flecks",
    ),
    fx(
      "sand-parchment",
      "Woven Linen Grain",
      "Tactile sunlit studio textile",
      "parchment",
      "#8f6f46",
      "#fff9ed",
      "Subtle daylight shift across woven warm linen",
      "Authentic editorial warm linen fiber texture",
    ),
    fx(
      "sand-shimmer",
      "Dune Shimmer",
      "Soft warm sandstone glow",
      "shimmer",
      "#e0a44c",
      "#ffe2ad",
      "Gentle warm sunlit wave pulsing across sand",
      "Luminous golden sandstone radiance",
    ),
    fx(
      "sand-bokeh",
      "Sunlit Bokeh",
      "Soft travertine light circles",
      "bokeh",
      "#d49746",
      "#ffdfaa",
      "Calm floating warm amber bokeh light orbs",
      "Dreamy warm cream-gold bokeh highlights",
    ),
  ],

  "anodized-rose": [
    fx(
      "rose-petals",
      "Rose Petals",
      "Silhouetted velvet rose drift",
      "petals",
      "#f29cb8",
      "#ffd1e0",
      "Soft velvet rose petals drifting across anodized plum",
      "Poised champagne-rose petal silhouettes",
    ),
    fx(
      "rose-sheen",
      "Rose-Gold Sheen",
      "Satin metallic studio sweep",
      "metal-sheen",
      "#ffd1df",
      "#a85b77",
      "Silky rose-gold reflection gliding smoothly",
      "Balanced anodized rose-gold luster",
    ),
    fx(
      "rose-sparkles",
      "Champagne Glints",
      "Delicate diamond rose twinkles",
      "sparkles",
      "#ffbdd2",
      "#ffffff",
      "Subtle sparkling rose-gold specular stars",
      "Crisp pinpoint champagne-rose glints",
    ),
    fx(
      "rose-bokeh",
      "Velvet Bokeh",
      "Warm blush-plum light orbs",
      "bokeh",
      "#eb86a8",
      "#ffccd9",
      "Softly floating warm blush bokeh circles",
      "Dreamy ambient rose-gold bokeh pools",
    ),
    fx(
      "rose-mist",
      "Dusk Silk Veil",
      "Soft rose-quartz atmosphere",
      "mist",
      "#d97c9d",
      "#2b1821",
      "Silky rose-plum evening sheen drifting gently",
      "Velvety rose-quartz atmospheric vignette",
    ),
  ],

  "midnight-ink": [
    fx(
      "midnight-stars",
      "Starfield",
      "Deep indigo night sky specks",
      "starfield",
      "#d9e2ff",
      "#8c9eff",
      "Calm twinkling midnight constellation pinpoints",
      "Crisp deep-night starfield dots",
    ),
    fx(
      "midnight-nebula",
      "Indigo Nebula",
      "Velvet twilight cosmos cloud",
      "nebula",
      "#6366f1",
      "#a855f7",
      "Slowly drifting indigo-violet cosmic veil",
      "Subtle midnight nebula luminosity",
    ),
    fx(
      "midnight-meteors",
      "Comet Streaks",
      "Sleek silver-indigo light trails",
      "meteors",
      "#c7d2fe",
      "#818cf8",
      "Occasional sleek diagonal shooting stars",
      "Minimalist etched comet light streaks",
    ),
    fx(
      "midnight-halo",
      "Indigo Rim Halo",
      "Subtle violet-blue horizon line",
      "edge-halo",
      "#818cf8",
      "#c7d2fe",
      "Quiet luminous indigo pulse along top edge",
      "Precision midnight-indigo top edge trace",
    ),
    fx(
      "midnight-grid",
      "Carbon Telemetry",
      "Fine indigo micro-weave grid",
      "micro-grid",
      "#818cf8",
      "#252a45",
      "Subtle shimmering midnight coordinate mesh",
      "Hairline indigo precision micro-grid",
    ),
  ],
};

export const ALL_THEME_EFFECT_MAP: ReadonlyMap<
  string,
  { readonly presetId: BrowserThemePresetId; readonly option: ThemeEffectOption }
> = new Map(
  (
    Object.entries(THEME_EFFECTS_BY_PRESET) as [
      BrowserThemePresetId,
      readonly ThemeEffectOption[],
    ][]
  ).flatMap(([presetId, list]) => list.map((option) => [option.id, { presetId, option }] as const)),
);

export function getThemeEffectOptions(
  presetId: BrowserThemePresetId,
): readonly ThemeEffectOption[] {
  return THEME_EFFECTS_BY_PRESET[presetId] ?? THEME_EFFECTS_BY_PRESET["brushed-chrome"];
}

export function getDefaultThemeEffectIds(presetId: BrowserThemePresetId): string[] {
  return getThemeEffectOptions(presetId)
    .filter((o) => o.defaultOn)
    .map((o) => o.id)
    .slice(0, MAX_EFFECTS_PER_THEME);
}

export function resolveActiveThemeEffectIds(
  settings: Pick<
    Settings,
    | "themeSurfaceMode"
    | "themePresetId"
    | "themeEffectsEnabled"
    | "themeEffectsByTheme"
    | "visualStyle"
  >,
): string[] {
  if (!settings.themeEffectsEnabled || settings.visualStyle === "high-contrast") {
    return [];
  }
  if (settings.themeSurfaceMode !== "preset") {
    return [];
  }
  const options = getThemeEffectOptions(settings.themePresetId);
  const validIds = new Set(options.map((o) => o.id));
  const byTheme = settings.themeEffectsByTheme;
  if (byTheme && Object.hasOwn(byTheme, settings.themePresetId)) {
    const chosen = byTheme[settings.themePresetId];
    if (Array.isArray(chosen)) {
      const out: string[] = [];
      for (const id of chosen) {
        if (validIds.has(id) && !out.includes(id)) {
          out.push(id);
          if (out.length >= MAX_EFFECTS_PER_THEME) break;
        }
      }
      return out;
    }
  }
  return getDefaultThemeEffectIds(settings.themePresetId);
}

export function resolveActiveThemeEffects(
  settings: Pick<
    Settings,
    | "themeSurfaceMode"
    | "themePresetId"
    | "themeEffectsEnabled"
    | "themeEffectsByTheme"
    | "visualStyle"
  >,
): ThemeEffectOption[] {
  const activeIds = resolveActiveThemeEffectIds(settings);
  if (activeIds.length === 0) return [];
  const options = getThemeEffectOptions(settings.themePresetId);
  const map = new Map(options.map((o) => [o.id, o]));
  const out: ThemeEffectOption[] = [];
  for (const id of activeIds) {
    const opt = map.get(id);
    if (opt) out.push(opt);
  }
  return out;
}

export function isThemeEffectAnimated(
  effectId: string,
  settings: Pick<Settings, "themeEffectsAnimated" | "themeEffectsStaticIds" | "motionStyle">,
): boolean {
  if (!settings.themeEffectsAnimated || settings.motionStyle === "off") {
    return false;
  }
  return !settings.themeEffectsStaticIds.includes(effectId);
}

// ============================================================================
// Pure CSP-Safe Vector & Atmospheric Layer Builder (Zero innerHTML, Zero url())
// ============================================================================

function svgEl(
  doc: Document,
  tag: string,
  attrs: Record<string, string>,
  children?: readonly SVGElement[],
): SVGElement {
  const node = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  if (children) {
    for (const child of children) {
      node.appendChild(child);
    }
  }
  return node;
}

function makeSnowflakeSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 24 24", width: "16", height: "16", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M12 2v20M3.34 7l17.32 10M20.66 7L3.34 17M12 5.2l-2-1.8M12 5.2l2-1.8M12 18.8l-2 1.8M12 18.8l2 1.8M6.1 8.6l-.6-2.6M6.1 8.6l-2.5.8M17.9 15.4l.6 2.6M17.9 15.4l2.5-.8M17.9 8.6l2.5.8M17.9 8.6l.6-2.6M6.1 15.4l-2.5-.8M6.1 15.4l-.6 2.6",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.5",
        "stroke-linecap": "round",
      }),
      svgEl(doc, "circle", { cx: "12", cy: "12", r: "1.6", fill: "currentColor" }),
    ],
  );
}

function makeFrostCornerSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 120 42", preserveAspectRatio: "none", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M0 0 L42 0 C28 9 16 17 0 29 Z",
        fill: "currentColor",
        opacity: "0.22",
      }),
      svgEl(doc, "path", {
        d: "M4 2 L36 10 M12 4 L22 14 M22 6 L30 3 M6 10 L24 22 M14 15 L14 25 M2 18 L18 28 M34 2 L54 7 M44 4 L50 11",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.1",
        "stroke-linecap": "round",
        opacity: "0.78",
      }),
      svgEl(doc, "path", {
        d: "M58 2 L74 5 M64 3 L68 9 M82 1 L96 4",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "0.9",
        "stroke-linecap": "round",
        opacity: "0.48",
      }),
    ],
  );
}

function makeSakuraPetalSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 20 20", width: "14", height: "14", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M10 2 C13.8 5.2 16 9.8 14.2 14.4 C13.2 16.9 11.4 18 10 16.4 C8.6 18 6.8 16.9 5.8 14.4 C4 9.8 6.2 5.2 10 2 Z",
        fill: "currentColor",
      }),
      svgEl(doc, "path", {
        d: "M10 4.5 C10.4 8.5 10.2 12 10 15.2",
        fill: "none",
        stroke: "#ffffff",
        "stroke-width": "0.8",
        opacity: "0.55",
      }),
    ],
  );
}

function makeLeafSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 24 24", width: "15", height: "15", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M12 2 L14.1 7.6 L19.4 6.2 L16.2 11.1 L21 13.6 L15.4 15.4 L16.6 19.2 L12.7 17.5 L12.7 22 L11.3 22 L11.3 17.5 L7.4 19.2 L8.6 15.4 L3 13.6 L7.8 11.1 L4.6 6.2 L9.9 7.6 Z",
        fill: "currentColor",
      }),
    ],
  );
}

function makeSparkleSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 20 20", width: "13", height: "13", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M10 1 L11.8 8.2 L19 10 L11.8 11.8 L10 19 L8.2 11.8 L1 10 L8.2 8.2 Z",
        fill: "currentColor",
      }),
    ],
  );
}

function makeKintsugiSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 800 40", preserveAspectRatio: "none", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M0 26 L74 19 L118 28 L192 14 L268 24 L318 11 L410 25 L488 15 L556 27 L642 12 L718 22 L800 16",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        opacity: "0.72",
      }),
      svgEl(doc, "path", {
        d: "M192 14 L224 4 M318 11 L344 2 M488 15 L516 36 M642 12 L668 3",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "0.85",
        "stroke-linecap": "round",
        opacity: "0.52",
      }),
    ],
  );
}

function makeCrackleSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 800 40", preserveAspectRatio: "none", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M24 0 L52 17 L96 12 L134 40 M188 0 L214 22 L262 18 L294 40 M372 0 L402 14 L448 26 L486 40 M558 0 L584 21 L636 16 L674 40 M728 0 L756 18 L790 40",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "0.9",
        opacity: "0.42",
      }),
      svgEl(doc, "path", {
        d: "M52 17 L28 38 M214 22 L176 38 M402 14 L366 36 M584 21 L546 39",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "0.7",
        opacity: "0.3",
      }),
    ],
  );
}

function makeIcicleStripSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 800 22", preserveAspectRatio: "none", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M0 0 H800 V2 L768 12 L746 3 L712 16 L690 3 L648 11 L624 2 L578 18 L556 3 L512 10 L488 2 L438 15 L414 3 L370 11 L344 2 L292 17 L268 3 L222 10 L198 2 L148 15 L126 3 L78 12 L52 2 L18 14 L0 3 Z",
        fill: "currentColor",
        opacity: "0.42",
      }),
    ],
  );
}

function makeDropletSvg(doc: Document): SVGElement {
  return svgEl(
    doc,
    "svg",
    { viewBox: "0 0 14 18", width: "9", height: "12", "aria-hidden": "true" },
    [
      svgEl(doc, "path", {
        d: "M7 1.2 C9.4 5.4 12.2 8.4 12.2 11.6 C12.2 14.5 9.9 16.8 7 16.8 C4.1 16.8 1.8 14.5 1.8 11.6 C1.8 8.4 4.6 5.4 7 1.2 Z",
        fill: "currentColor",
        opacity: "0.52",
      }),
      svgEl(doc, "ellipse", {
        cx: "5.2",
        cy: "11.2",
        rx: "1.2",
        ry: "2.1",
        fill: "#ffffff",
        opacity: "0.78",
      }),
    ],
  );
}

function populateEffectLayer(doc: Document, layer: HTMLElement, opt: ThemeEffectOption): void {
  const { primitive } = opt;

  if (
    primitive === "snowflakes" ||
    primitive === "petals" ||
    primitive === "leaves" ||
    primitive === "sparkles"
  ) {
    const count = 8;
    for (let i = 0; i < count; i++) {
      const p = doc.createElement("span");
      p.className = `hb-fx-p hb-fx-p-${i + 1}`;
      const icon =
        primitive === "snowflakes"
          ? makeSnowflakeSvg(doc)
          : primitive === "petals"
            ? makeSakuraPetalSvg(doc)
            : primitive === "leaves"
              ? makeLeafSvg(doc)
              : makeSparkleSvg(doc);
      p.appendChild(icon);
      layer.appendChild(p);
    }
    return;
  }

  if (primitive === "frost") {
    const left = doc.createElement("span");
    left.className = "hb-fx-frost-corner hb-fx-frost-left";
    left.appendChild(makeFrostCornerSvg(doc));
    const right = doc.createElement("span");
    right.className = "hb-fx-frost-corner hb-fx-frost-right";
    right.appendChild(makeFrostCornerSvg(doc));
    layer.appendChild(left);
    layer.appendChild(right);
    return;
  }

  if (primitive === "icicles") {
    const strip = doc.createElement("span");
    strip.className = "hb-fx-icicle-strip";
    strip.appendChild(makeIcicleStripSvg(doc));
    layer.appendChild(strip);
    return;
  }

  if (primitive === "kintsugi" || primitive === "crackle") {
    const mesh = doc.createElement("span");
    mesh.className = primitive === "kintsugi" ? "hb-fx-veins" : "hb-fx-crackle";
    mesh.appendChild(primitive === "kintsugi" ? makeKintsugiSvg(doc) : makeCrackleSvg(doc));
    layer.appendChild(mesh);
    return;
  }

  if (primitive === "dew" || primitive === "rain-droplets") {
    const count = 7;
    for (let i = 0; i < count; i++) {
      const drop = doc.createElement("span");
      drop.className = `hb-fx-drop hb-fx-drop-${i + 1}`;
      drop.appendChild(makeDropletSvg(doc));
      layer.appendChild(drop);
    }
    return;
  }

  if (
    primitive === "embers" ||
    primitive === "fireflies" ||
    primitive === "pollen" ||
    primitive === "goldleaf" ||
    primitive === "sparks" ||
    primitive === "starfield"
  ) {
    const count = primitive === "starfield" ? 10 : 8;
    for (let i = 0; i < count; i++) {
      const orb = doc.createElement("span");
      orb.className = `hb-fx-orb hb-fx-orb-${i + 1}`;
      layer.appendChild(orb);
    }
    return;
  }

  if (primitive === "bokeh" || primitive === "ripples" || primitive === "meteors") {
    const count = primitive === "meteors" ? 4 : 5;
    for (let i = 0; i < count; i++) {
      const item = doc.createElement("span");
      item.className = `hb-fx-motif hb-fx-motif-${i + 1}`;
      layer.appendChild(item);
    }
    return;
  }

  // Atmospheric gradient/beam primitives (aurora, sunbeams, breeze, caustics, shimmer,
  // metal-sheen, chamfer, vignette, edge-halo, nebula, micro-grid, rain-streaks,
  // lightning, clouds, parchment, mist, snowdrift) render via 1-2 ultra-light spans
  const bandA = doc.createElement("span");
  bandA.className = "hb-fx-band hb-fx-band-a";
  const bandB = doc.createElement("span");
  bandB.className = "hb-fx-band hb-fx-band-b";
  layer.appendChild(bandA);
  layer.appendChild(bandB);
}

/**
 * O(1)-diffed renderer for the shared `.hb-fx-stage` backdrop inside both the live Hover Bar
 * (`src/content/bar-ui.ts`) and Settings Live Preview (`src/options/options.ts`).
 */
export function syncThemeEffectsStage(
  stageEl: HTMLElement,
  settings: Pick<
    Settings,
    | "themeSurfaceMode"
    | "themePresetId"
    | "themeEffectsEnabled"
    | "themeEffectsAnimated"
    | "themeEffectIntensityPct"
    | "themeEffectsByTheme"
    | "themeEffectsStaticIds"
    | "motionStyle"
    | "visualStyle"
  >,
): void {
  const activeEffects = resolveActiveThemeEffects(settings);
  const intensity = Math.max(0.25, Math.min(1, settings.themeEffectIntensityPct / 100));
  stageEl.style.setProperty("--hb-fx-intensity", String(intensity));

  const layerEntries = activeEffects.map((opt) => ({
    opt,
    animated: isThemeEffectAnimated(opt.id, settings),
  }));

  const sig =
    layerEntries.length === 0
      ? "none"
      : layerEntries.map((e) => `${e.opt.id}:${e.animated ? "1" : "0"}`).join("|");

  if (stageEl.dataset.fxSig === sig) {
    return;
  }
  stageEl.dataset.fxSig = sig;
  stageEl.dataset.fxCount = String(layerEntries.length);

  while (stageEl.firstChild) {
    stageEl.removeChild(stageEl.firstChild);
  }

  if (layerEntries.length === 0) {
    return;
  }

  const doc = stageEl.ownerDocument;
  const frag = doc.createDocumentFragment();
  for (const { opt, animated } of layerEntries) {
    const layer = doc.createElement("div");
    layer.className = "hb-fx-layer";
    layer.dataset.fxId = opt.id;
    layer.dataset.fxPrimitive = opt.primitive;
    layer.dataset.fxAnimated = animated ? "true" : "false";
    layer.style.setProperty("--hb-fx-tint", opt.tint);
    layer.style.setProperty("--hb-fx-tint2", opt.secondaryTint);
    populateEffectLayer(doc, layer, opt);
    frag.appendChild(layer);
  }
  stageEl.appendChild(frag);
}
