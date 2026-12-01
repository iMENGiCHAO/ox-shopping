import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({ delivered: true })) }));
vi.mock("@/lib/mail", () => ({ sendMail }));

describe("deferred first mail attempt", () => {
  it("persists the outbox row without blocking on the provider", async () => {
    const { queueMail } = await import("@/server/services/mail-outbox.service");
    const result = await queueMail(
      {
        to: "deferred@example.com",
        template: "verify-email",
        data: { name: "Deferred", link: "https://shop.example.com/verify" },
      },
      { deferFirstAttempt: true },
    );
    expect(result).toMatchObject({ queued: true, delivered: false });
    expect(sendMail).not.toHaveBeenCalled();
    const row = await prisma.mailOutbox.findUniqueOrThrow({ where: { id: result.outboxId } });
    expect(row.status).toBe("PENDING");
    await prisma.mailOutbox.delete({ where: { id: row.id } });
  });
});
