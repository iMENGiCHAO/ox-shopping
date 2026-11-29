"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RefundDialog } from "@/components/shop/refund-dialog";
import { useT } from "@/components/shop/lang-provider";
import type { RefundStatus } from "@prisma/client";

export interface RefundEntryProps {
  orderNumber: string;
  /** 退款上限（COD 已含到付费） */
  total: number;
  /** 当前及历史退款按路由同一状态集合占用的金额 */
  occupiedAmount?: number;
  /** Whether the current order status allows a refund request */
  refundable: boolean;
  /** 订单币种（用于金额展示） */
  currency?: string;
  /** 订单创建时的汇率快照 */
  exchangeRate?: number;
  /** 占用退款额度的当前/历史状态；REJECTED 不占用，传 null 时可重新申请 */
  activeRefundStatus?: RefundStatus | null;
  /** 游客订单的查询令牌（登录单为 null） */
  token?: string | null;
}

/** Refund entry (client): 当前/历史状态 + 剩余额度申请入口 */
export function RefundEntry({
  orderNumber,
  total,
  occupiedAmount = 0,
  refundable,
  currency,
  exchangeRate,
  activeRefundStatus,
  token,
}: RefundEntryProps) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const remainingAmount = Math.max(0, Math.round((total - occupiedAmount) * 100) / 100);

  const statusLabel =
    activeRefundStatus === "REQUESTED"
      ? t("Refund under review")
      : activeRefundStatus === "APPROVED"
        ? t("Refund approved")
        : activeRefundStatus === "PENDING"
          ? t("Processing")
          : activeRefundStatus === "REFUNDED"
            ? t("Refunded")
            : activeRefundStatus === "FAILED"
              ? t("Operation failed")
              : null;

  if (!statusLabel && (!refundable || remainingAmount <= 0)) return null;
  return (
    <>
      {statusLabel ? (
        <div className="flex items-center justify-center rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {statusLabel}
        </div>
      ) : null}
      {refundable && remainingAmount > 0 && activeRefundStatus !== "REQUESTED" ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setOpen(true)}
          >
            {t("Request a refund")}
          </Button>
          <RefundDialog
            orderNumber={orderNumber}
            token={token}
            maxAmount={remainingAmount}
            currency={currency}
            exchangeRate={exchangeRate}
            open={open}
            onOpenChange={setOpen}
          />
        </>
      ) : null}
    </>
  );
}
