import { describe, expect, it } from "vitest";
import { getCheckoutPaymentGate } from "@/lib/payment/checkout-gate";

const channels = [
  { code: "paypal", available: false },
  { code: "stripe", available: true },
];

describe("checkout payment submit gate", () => {
  it("blocks when the channel list is empty or contains zero ready channels", () => {
    expect(getCheckoutPaymentGate([], null)).toBe("NO_READY_CHANNEL");
    expect(getCheckoutPaymentGate([{ code: "paypal", available: false }], "paypal")).toBe(
      "NO_READY_CHANNEL",
    );
  });

  it("blocks a missing, stale, or not-ready selection", () => {
    expect(getCheckoutPaymentGate(channels, null)).toBe("SELECT_READY_CHANNEL");
    expect(getCheckoutPaymentGate(channels, "paypal")).toBe("SELECT_READY_CHANNEL");
    expect(getCheckoutPaymentGate(channels, "mock")).toBe("SELECT_READY_CHANNEL");
  });

  it("allows COD to proceed with zero online channels", () => {
    expect(getCheckoutPaymentGate([], null, true)).toBeNull();
  });

  it("allows a fully discounted zero-total order without an online channel", () => {
    expect(getCheckoutPaymentGate([], null, false, 0)).toBeNull();
  });

  it("allows online submit only with a currently ready selected channel", () => {
    expect(getCheckoutPaymentGate(channels, "stripe", false)).toBeNull();
  });
});
