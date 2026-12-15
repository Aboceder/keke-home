/** 主题模式：auto 按设备本地时间自动，day 固定浅色，night 固定深色 */
export const THEME_STORAGE_KEY = "theme:v2";
/** 旧 key：本次更新强制迁移到 auto，之后不再读取 */
export const LEGACY_THEME_STORAGE_KEY = "theme";
export const AUTO_THEME = "auto" as const;
export const DEFAULT_THEME = "day" as const;
export const DARK_THEME = "night" as const;

/** 旧版主题名（sage / dracula）迁移到新的 day / night */
const LEGACY_THEME_ALIASES: Record<string, Theme> = {
  sage: DEFAULT_THEME,
  dracula: DARK_THEME,
};

export type Theme = typeof DEFAULT_THEME | typeof DARK_THEME;
export type ThemeMode = Theme | typeof AUTO_THEME;

export const THEME_COLORS: Record<Theme, string> = {
  day: "#FFF6E5",
  night: "#15171C",
};

/** 自动模式的夜间时段：[19:00, 次日 07:00) 用深色，其余浅色 */
export const NIGHT_START_HOUR = 19;
export const NIGHT_END_HOUR = 7;

export const THEME_MODE_LABEL: Record<ThemeMode, string> = {
  auto: "自动",
  day: "浅色",
  night: "深色",
};

export function isTheme(value: string | null): value is Theme {
  return value === DEFAULT_THEME || value === DARK_THEME;
}

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === AUTO_THEME || isTheme(value);
}

/** 读取存储值并兼容旧主题名，无效值回落到 auto */
export function normalizeThemeMode(value: string | null): ThemeMode {
  if (isThemeMode(value)) return value;
  if (value && value in LEGACY_THEME_ALIASES) return LEGACY_THEME_ALIASES[value];
  return AUTO_THEME;
}

/** 解析最终主题；auto 用设备本地时间判断，不依赖服务器时区 */
export function resolveTheme(mode: ThemeMode, now: Date = new Date()): Theme {
  if (mode !== AUTO_THEME) return mode;
  const hour = now.getHours();
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR ? DARK_THEME : DEFAULT_THEME;
}

/** 手动切换顺序：自动 → 浅色 → 深色 → 自动 */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  if (mode === AUTO_THEME) return DEFAULT_THEME;
  if (mode === DEFAULT_THEME) return DARK_THEME;
  return AUTO_THEME;
}
