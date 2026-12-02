import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("admin workbench shell", () => {
  it("uses the approved cool-white canvas, ink text and light borders", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("--background: 210 20% 98%");
    expect(css).toContain("--foreground: 220 10% 10%");
    expect(css).toContain("--muted-foreground: 215 8% 43%");
    expect(css).toContain("--border: 220 13% 91%");
    expect(css).toContain("--radius: 0.75rem");
  });

  it("uses a light sidebar with a precise active navigation marker", () => {
    const css = read("src/app/globals.css");
    const shell = read("src/components/admin/admin-shell-server.tsx");
    expect(shell).toContain("admin-nav-link");
    expect(shell).toContain("admin-nav-link-active");
    expect(shell).toContain("admin-topbar");
    expect(css).toContain(".admin-theme .admin-nav-link-active::before");
  });

  it("gives page titles and descriptions a clear hierarchy", () => {
    const html = renderToStaticMarkup(
      React.createElement(AdminPageHeader, {
        title: "Products",
        description: "Manage catalog, variants and inventory",
      }),
    );
    expect(html).toContain("admin-page-header");
    expect(html).toContain("admin-page-title");
    expect(html).toContain("admin-page-description");
    expect(html).not.toContain("text-3xl font-bold");
  });
});
