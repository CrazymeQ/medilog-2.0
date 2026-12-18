// Server-side QR PNG generation (used by the Telegram bot).
// qrcode.react renders an SVG string; sharp rasterises it to PNG.
//
// `react-dom/server` is loaded via a computed dynamic import so Next.js
// doesn't statically alias it to its restricted build shim — at runtime Node
// resolves the real react-dom/server (which has renderToStaticMarkup).
import React from "react";
import { QRCodeSVG } from "qrcode.react";
import sharp from "sharp";

const REACT_DOM_SERVER = "react-dom/server";

export async function generateQrPng(
  value: string,
  size = 320,
): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const server: any = await import(REACT_DOM_SERVER);
  const renderToStaticMarkup: (el: React.ReactElement) => string =
    server.renderToStaticMarkup ?? server.default?.renderToStaticMarkup;

  const svg = renderToStaticMarkup(
    React.createElement(QRCodeSVG, { value, size, fgColor: "#0f172a" }),
  );
  return sharp(Buffer.from(svg)).png().toBuffer();
}
