export interface CheckoutPaymentChannel {
  code: string;
  available: boolean;
}

export type CheckoutPaymentGate = "NO_READY_CHANNEL" | "SELECT_READY_CHANNEL";

/** Client-side submit guard; the orders API repeats this check with authoritative data. */
export function getCheckoutPaymentGate(
  channels: readonly CheckoutPaymentChannel[],
  selectedChannel: string | null,
  isCashOnDelivery = false,
  total = 1,
): CheckoutPaymentGate | null {
  if (isCashOnDelivery || total <= 0) return null;
  const ready = channels.filter((channel) => channel.available);
  if (ready.length === 0) return "NO_READY_CHANNEL";
  if (!selectedChannel || !ready.some((channel) => channel.code === selectedChannel)) {
    return "SELECT_READY_CHANNEL";
  }
  return null;
}
