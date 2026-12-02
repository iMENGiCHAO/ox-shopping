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

  it("keeps the same navigation semantics in the mobile drawer", () => {
    const drawer = read("src/components/admin/admin-mobile-drawer.tsx");
    expect(drawer).toContain("admin-nav-link");
    expect(drawer).toContain("admin-nav-link-active");
    expect(drawer).toContain("admin-sidebar");
  });
});

describe("admin dashboard hierarchy", () => {
  it("distinguishes stat labels, values, icons and operational signals", () => {
    const page = read("src/app/admin/page.tsx");
    expect(page).toContain("admin-stat-card");
    expect(page).toContain("admin-stat-value");
    expect(page).toContain("admin-stat-label");
    expect(page).toContain("admin-stat-icon");
    expect(page).toContain("admin-signal-strip");
    expect(page).toContain("admin-signal-link");
  });

  it("uses quiet section cards and a monochrome trend chart", () => {
    const page = read("src/app/admin/page.tsx");
    const chart = read("src/components/admin/sales-trend-chart.tsx");
    expect(page.match(/admin-section-card/g)?.length).toBeGreaterThanOrEqual(4);
    expect(page).toContain("admin-section-header");
    expect(chart).toContain('stroke="#17191D"');
    expect(chart).toContain('stroke="#9AA3AD"');
    expect(chart).not.toContain('stroke="#3b82f6"');
  });
});

describe("admin tables and forms", () => {
  it("uses compact table rows with tabular numbers and quiet headers", () => {
    const table = read("src/components/ui/table.tsx");
    const css = read("src/app/globals.css");
    expect(table).toContain("admin-table");
    expect(table).toContain("admin-table-head");
    expect(table).toContain("admin-table-cell");
    expect(css).toContain(".admin-theme .admin-table thead th");
    expect(css).toContain(".admin-theme .admin-table tbody td");
    expect(css).toContain("font-variant-numeric: tabular-nums");
  });

  it("uses restrained badges, controls and visible focus states", () => {
    const css = read("src/app/globals.css");
    expect(read("src/components/ui/badge.tsx")).toContain("admin-badge");
    expect(read("src/components/ui/button.tsx")).toContain("admin-button");
    expect(css).toContain(".admin-theme .admin-badge");
    expect(css).toContain(".admin-theme .admin-button");
    expect(css).toContain(".admin-theme :focus-visible");
    expect(css).toContain(".admin-theme .admin-section-header");
  });
});
