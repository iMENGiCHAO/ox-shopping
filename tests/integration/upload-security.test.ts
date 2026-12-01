import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    send = send;
  }
  class PutObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  class DeleteObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  class GetObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  class HeadObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  return { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand };
});
vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(async () => "https://s3.test/signed-upload"),
}));
vi.mock("@/lib/env", () => ({
  env: {
    S3_ENDPOINT: "https://s3.test",
    S3_ACCESS_KEY_ID: "test",
    S3_SECRET_ACCESS_KEY: "test",
    S3_REGION: "us-east-1",
    S3_FORCE_PATH_STYLE: true,
    S3_BUCKET: "bucket",
    S3_PUBLIC_URL: "https://cdn.test",
    LOG_LEVEL: "info",
  },
  effectiveStorageDriver: "s3",
  isProduction: false,
}));

const key = "uploads/products/2026/11/owned-image.png";
const ownerId = "upload-owner-test";
const otherOwner = "upload-other-test";
let png: Buffer;

function mockObject(bytes: Buffer, size = bytes.byteLength) {
  send.mockImplementation(async (command: { constructor: { name: string } }) => {
    const name = command.constructor.name;
    if (name === "HeadObjectCommand") return { ContentLength: size, ContentType: "image/png" };
    if (name === "GetObjectCommand") {
      return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } };
    }
    return {};
  });
}

function deleteCalls() {
  return send.mock.calls.filter(([command]) => command.constructor.name === "DeleteObjectCommand");
}

async function makeTicket(overrides: Record<string, unknown> = {}) {
  return prisma.uploadTicket.create({
    data: {
      key,
      ownerId,
      purpose: "products",
      expectedMime: "image/png",
      expectedSize: png.byteLength,
      expiresAt: new Date(Date.now() + 60_000),
      ...overrides,
    },
  });
}

describe("upload ticket ownership and object safety", () => {
  beforeEach(async () => {
    send.mockReset();
    png = await sharp({ create: { width: 1, height: 1, channels: 3, background: "#ffffff" } })
      .png()
      .toBuffer();
    await prisma.uploadTicket.deleteMany({ where: { key } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherOwner] } } });
    await prisma.user.createMany({
      data: [
        {
          id: ownerId,
          email: "owner@upload.test",
          name: "Owner",
          passwordHash: "x",
          role: "ADMIN",
        },
        {
          id: otherOwner,
          email: "other@upload.test",
          name: "Other",
          passwordHash: "x",
          role: "ADMIN",
        },
      ],
    });
  });

  it("persists the owner, constraints and expiry when presigning", async () => {
    const { getPresignedUpload } = await import("@/lib/storage");
    const result = await getPresignedUpload(
      "photo.png",
      "image/png",
      png.byteLength,
      "products",
      ownerId,
    );
    expect(result).toMatchObject({ url: "https://s3.test/signed-upload" });
    expect(result?.key).toMatch(/^uploads\/products\//);
    expect(await prisma.uploadTicket.findUnique({ where: { key: result!.key } })).toMatchObject({
      ownerId,
      expectedMime: "image/png",
      expectedSize: png.byteLength,
      status: "PENDING",
    });
  });

  it("rejects a key without an owned pending ticket and never deletes the existing object", async () => {
    mockObject(png, png.byteLength + 1);
    const { completePresignedUpload } = await import("@/lib/storage");
    const result = await completePresignedUpload(key, "image/png", png.byteLength, ownerId);
    expect(result.ok).toBe(false);
    expect(deleteCalls()).toHaveLength(0);
  });

  it("rejects replay, expired and other-owner tickets without deleting", async () => {
    await makeTicket({ status: "COMPLETED" });
    await makeTicket({
      key: "uploads/products/2026/11/expired.png",
      expiresAt: new Date(Date.now() - 1000),
    });
    await makeTicket({ key: "uploads/products/2026/11/other.png", ownerId: otherOwner });
    mockObject(png, png.byteLength + 1);
    const { completePresignedUpload } = await import("@/lib/storage");
    for (const [k, owner] of [
      [key, ownerId],
      ["uploads/products/2026/11/expired.png", ownerId],
      ["uploads/products/2026/11/other.png", ownerId],
    ] as const) {
      expect((await completePresignedUpload(k, "image/png", png.byteLength, owner)).ok).toBe(false);
    }
    expect(deleteCalls()).toHaveLength(0);
  });

  it("deletes only the owned pending object after deterministic size validation fails", async () => {
    await makeTicket();
    mockObject(png, png.byteLength + 1);
    const { completePresignedUpload } = await import("@/lib/storage");
    const result = await completePresignedUpload(key, "image/png", png.byteLength, ownerId);
    expect(result.ok).toBe(false);
    expect(deleteCalls()).toHaveLength(1);
    expect(await prisma.uploadTicket.findUnique({ where: { key } })).toMatchObject({
      status: "FAILED",
    });
  });

  it("does not delete on S3/network errors and leaves the ticket retryable", async () => {
    await makeTicket();
    send.mockRejectedValue(new Error("network down"));
    const { completePresignedUpload } = await import("@/lib/storage");
    const result = await completePresignedUpload(key, "image/png", png.byteLength, ownerId);
    expect(result.ok).toBe(false);
    expect(deleteCalls()).toHaveLength(0);
    expect(await prisma.uploadTicket.findUnique({ where: { key } })).toMatchObject({
      status: "PENDING",
    });
  });

  it("completes a valid owned upload exactly once", async () => {
    await makeTicket();
    mockObject(png);
    const { completePresignedUpload } = await import("@/lib/storage");
    const first = await completePresignedUpload(key, "image/png", png.byteLength, ownerId);
    expect(first).toMatchObject({ ok: true, url: "https://cdn.test/" + key });
    expect(await prisma.uploadTicket.findUnique({ where: { key } })).toMatchObject({
      status: "COMPLETED",
    });
    expect((await completePresignedUpload(key, "image/png", png.byteLength, ownerId)).ok).toBe(
      false,
    );
    expect(deleteCalls()).toHaveLength(0);
  });

  it("does not delete an object while completion is validating it", async () => {
    await makeTicket({ status: "VALIDATING", expiresAt: new Date(Date.now() - 1000) });
    mockObject(png);
    const { cleanupExpiredUploadTickets } = await import("@/lib/storage");
    await cleanupExpiredUploadTickets();
    expect(deleteCalls()).toHaveLength(0);
    expect(await prisma.uploadTicket.findUnique({ where: { key } })).toMatchObject({
      status: "VALIDATING",
    });
  });

  it("expires only ticket-owned pending objects and preserves completed history", async () => {
    await makeTicket({ expiresAt: new Date(Date.now() - 1000) });
    await makeTicket({ key: "uploads/products/2026/11/completed.png", status: "COMPLETED" });
    mockObject(png);
    const { cleanupExpiredUploadTickets } = await import("@/lib/storage");
    await expect(cleanupExpiredUploadTickets()).resolves.toBe(1);
    expect(deleteCalls()).toHaveLength(1);
    expect(await prisma.uploadTicket.findUnique({ where: { key } })).toMatchObject({
      status: "EXPIRED",
    });
    expect(
      await prisma.uploadTicket.findUnique({
        where: { key: "uploads/products/2026/11/completed.png" },
      }),
    ).toMatchObject({ status: "COMPLETED" });
  });
});
