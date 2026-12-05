import type { Delivery } from "./delivery-contract";

export type DriverTab = "overview" | "deliveries" | "capture";
type DetailOrigin = "overview" | "deliveries" | "eligible";
export type DriverScreen =
  | { kind: DriverTab | "eligible" | "standalone" }
  | { kind: "detail" | "proof"; delivery: Delivery; from: DetailOrigin };

export function activeDriverTab(screen: DriverScreen): DriverTab {
  switch (screen.kind) {
    case "detail":
    case "proof": return screen.from === "eligible" ? "capture" : screen.from;
    case "eligible":
    case "standalone": return "capture";
    default: return screen.kind;
  }
}

export function backFromDriverScreen(screen: DriverScreen): DriverScreen {
  switch (screen.kind) {
    case "proof": return { ...screen, kind: "detail" };
    case "detail": return { kind: screen.from };
    case "eligible":
    case "standalone": return { kind: "capture" };
    default: return { kind: "overview" };
  }
}
