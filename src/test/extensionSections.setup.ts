import { vi } from "vitest";

vi.mock("@/extensions/client/dealSidebar", () => ({ DealSidebarSection: vi.fn(() => null) }));
vi.mock("@/extensions/client/leadActions", () => ({ LeadActions: vi.fn(() => null) }));
vi.mock("@/extensions/client/personSidebar", () => ({ PersonSidebarSection: vi.fn(() => null) }));
vi.mock("@/extensions/server/connections", () => ({ ConnectionsSection: vi.fn(() => null) }));
vi.mock("@/extensions/server/dashboard", () => ({ DashboardHeaderSection: vi.fn(() => null) }));
