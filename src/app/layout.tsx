import "@fontsource/baloo-2/500.css";
import "@fontsource/baloo-2/600.css";
import "@fontsource/baloo-2/700.css";
import type { Metadata, Viewport } from "next";
import {
  AUTO_THEME,
  DARK_THEME,
  DEFAULT_THEME,
  LEGACY_THEME_STORAGE_KEY,
  NIGHT_END_HOUR,
  NIGHT_START_HOUR,
  THEME_COLORS,
  THEME_STORAGE_KEY,
} from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "可可的喂养台",
  description: "可可的喂养、排便与照片记录",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.png",
    apple: "/icon.png",
  },
  appleWebApp: {
    title: "可可的喂养台",
    statusBarStyle: "default",
  },
  // Next.js 16 的 appleWebApp.capable 有 bug（生成成了 mobile-web-app-capable），
  // 这里用 other 手动补上 iOS 独立窗口需要的 meta
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFF6E5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" data-theme={DEFAULT_THEME} data-theme-mode={AUTO_THEME} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var KEY="${THEME_STORAGE_KEY}",LEGACY="${LEGACY_THEME_STORAGE_KEY}",AUTO="${AUTO_THEME}",LIGHT="${DEFAULT_THEME}",DARK="${DARK_THEME}";var stored=localStorage.getItem(KEY);if(stored==="sage")stored=LIGHT;if(stored==="dracula")stored=DARK;var mode=stored===AUTO||stored===LIGHT||stored===DARK?stored:AUTO;if(localStorage.getItem(LEGACY)!==null)localStorage.removeItem(LEGACY);var h=new Date().getHours();var theme=mode===AUTO?((h>=${NIGHT_START_HOUR}||h<${NIGHT_END_HOUR})?DARK:LIGHT):mode;var r=document.documentElement;r.setAttribute("data-theme",theme);r.setAttribute("data-theme-mode",mode);r.style.colorScheme=theme===DARK?"dark":"light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",theme===DARK?"${THEME_COLORS[DARK_THEME]}":"${THEME_COLORS[DEFAULT_THEME]}")}catch(e){}})()`,
          }}
        />
      </head>
      <body className="min-h-svh antialiased">
        {/* iOS 主屏幕 Web App 的状态栏取色条：只声明页面底色、不绘制任何内容 */}
        <div className="ios-top-edge" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
