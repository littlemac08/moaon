import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "모아온 — 작은 오늘을 모아, 더 나은 나로",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "모아온",
    statusBarStyle: "default",
    startupImage: [
      [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3],
      [360, 780, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3],
      [414, 896, 2], [414, 896, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3],
    ].map(([width, height, scale]) => ({
      url: `/startup/${width}x${height}@${scale}.png`,
      media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: portrait)`,
    })),
  },
  icons: { apple: "/icon-180.png" },
  description:
    "나를 위해 쓴 시간과 일에 쓴 시간을 함께 돌아봐요. Life에는 루틴을, Work에는 연결한 AI의 작업 시간을 기록해요.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f3f6fa",
};
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
