import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "__inter_sentinel_var", className: "__inter_sentinel_class" }),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-nonce": "nonce-1" })),
}));
vi.mock("@/components/providers", () => ({
  Providers: ({ children }: { children: React.ReactNode }) => children,
}));

interface AnyElement {
  type: unknown;
  props: { children?: unknown };
}

function findElement(node: unknown, type: unknown): AnyElement | undefined {
  if (Array.isArray(node)) {
    return node.map((child) => findElement(child, type)).find((found) => found !== undefined);
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return undefined;
  const element = node as AnyElement;
  return element.type === type ? element : findElement(element.props.children, type);
}

describe("root layout", () => {
  it("applies the Inter font variable class to the document root", async () => {
    const { default: RootLayout } = await import("./layout");
    const tree = (await RootLayout({ children: null })) as { props: { className?: string } };
    expect(tree.props.className).toContain("__inter_sentinel_var");
    expect(tree.props.className).toContain("antialiased");
  });

  it("gives the theme script the nonce of the request", async () => {
    const { default: RootLayout } = await import("./layout");
    const { AppearanceScript } = await import("@/features/theme/AppearanceScript");
    const tree = await RootLayout({ children: null });
    expect(findElement(tree, AppearanceScript)?.props).toMatchObject({ nonce: "nonce-1" });
  });
});
