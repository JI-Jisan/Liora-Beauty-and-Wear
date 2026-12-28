import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import {
  ensurePdfBanglaFontLoaded,
  drawSmartText,
  splitSmartText,
} from "./pdfBanglaText";

async function loadLogoPngDataUrl() {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  try {
    const res = await fetch("/liora-logo.svg");
    if (!res.ok) return null;
    const svgText = await res.text();
    const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });

    const w = 360;
    const h = Math.max(80, Math.round((img.height / Math.max(1, img.width)) * w));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    return { dataUrl: canvas.toDataURL("image/png"), aspect: w / h };
  } catch {
    return null;
  }
}

/**
 * Generates and downloads a branded LIORA Beauty & Wear Reseller Payout Receipt PDF in 1 click.
 */
export async function downloadPayoutReceiptPdf(payout, orders = [], customer = null) {
  if (!payout) return;

  await ensurePdfBanglaFontLoaded();

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const receiptNo = payout.receiptNumber || `RCP-${String(payout._id || Date.now()).slice(-6).toUpperCase()}`;
  const amount = Math.abs(Number(payout.amountAbs ?? payout.amount ?? 0));
  const paidDate = new Date(payout.paidAt || payout.createdAt || Date.now());
  const dateStr = paidDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const timeStr = paidDate.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  const isPaid = payout.status === "completed";

  const storeName =
    customer?.resellerStoreName ||
    payout.resellerStoreName ||
    customer?.name ||
    payout.resellerName ||
    "Reseller Partner";
  const resellerName = customer?.name || payout.resellerName || "";
  const resellerEmail = customer?.email || payout.resellerEmail || "";
  const resellerPhone = customer?.phone || customer?.resellerStorePhone || payout.resellerPhone || "";

  // Brand Palette (LIORA Rose + Blush Pink + Slate)
  const primaryRose = [190, 18, 60];   // #be123c
  const blushBg = [255, 241, 242];     // #fff1f2
  const blushBorder = [254, 205, 211]; // #fecdd3
  const emerald = [22, 163, 74];       // #16a34a
  const emeraldBg = [240, 253, 244];   // #f0fdf4
  const darkNavy = [15, 23, 42];       // #0f172a
  const muted = [100, 116, 139];       // #64748b
  const borderLine = [226, 232, 240];  // #e2e8f0

  // Top rose accent stripe
  doc.setFillColor(...primaryRose);
  doc.rect(0, 0, 210, 5, "F");

  // Header Logo / Brand Title
  const logo = await loadLogoPngDataUrl();
  if (logo?.dataUrl) {
    const logoH = 11;
    const logoW = Math.min(48, logoH * logo.aspect);
    doc.addImage(logo.dataUrl, "PNG", 14, 11, logoW, logoH);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text("Official Reseller Payout Invoice & Money Receipt", 14, 26);
    doc.text("Web: www.liorabeautyandwear.com  |  Support: 01837223147", 14, 30);
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(...primaryRose);
    doc.text("LIORA BEAUTY & WEAR", 14, 18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...muted);
    doc.text("Official Reseller Payout Invoice & Money Receipt", 14, 23.5);
    doc.text("Web: www.liorabeautyandwear.com  |  Support: 01837223147", 14, 28);
  }

  // Right-side PAID Badge & Invoice Number
  doc.setFillColor(...(isPaid ? emerald : [217, 119, 6]));
  doc.roundedRect(160, 11, 36, 7.5, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(isPaid ? "PAID INVOICE" : "PENDING PAYOUT", 178, 16, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...darkNavy);
  doc.text(receiptNo, 196, 24.5, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text(`Date: ${dateStr}, ${timeStr}`, 196, 29.5, { align: "right" });

  // Divider
  doc.setDrawColor(...blushBorder);
  doc.setLineWidth(0.5);
  doc.line(14, 35, 196, 35);

  // Two Side-by-Side Info Cards
  const cardY = 40;
  const cardH = 34;

  // Left Card: Beneficiary Reseller
  doc.setFillColor(...blushBg);
  doc.setDrawColor(...blushBorder);
  doc.roundedRect(14, cardY, 88, cardH, 2.5, 2.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(...primaryRose);
  doc.text("BENEFICIARY RESELLER", 18, cardY + 6.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...darkNavy);
  drawSmartText(doc, storeName, 18, cardY + 13, { fontSizePt: 11, fontStyle: "bold", maxWidthMm: 80, color: darkNavy });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  let leftY = cardY + 19;
  if (resellerName && resellerName !== storeName) {
    drawSmartText(doc, `Name: ${resellerName}`, 18, leftY, { fontSizePt: 8.5, maxWidthMm: 80, color: muted });
    leftY += 4.5;
  }
  if (resellerEmail) {
    doc.text(`Email: ${resellerEmail}`, 18, leftY);
    leftY += 4.5;
  }
  if (resellerPhone) {
    doc.text(`Phone: ${resellerPhone}`, 18, leftY);
  }

  // Right Card: Payment Disbursement
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...borderLine);
  doc.roundedRect(108, cardY, 88, cardH, 2.5, 2.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(...muted);
  doc.text("DISBURSEMENT DETAILS", 112, cardY + 6.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.2);
  doc.setTextColor(...darkNavy);
  doc.text(`Method: ${payout.payoutMethod || "bKash"}`, 112, cardY + 13);
  doc.text(`Account: ${payout.payoutAccount || "N/A"}`, 112, cardY + 18.2);
  doc.setTextColor(...(isPaid ? emerald : darkNavy));
  doc.text(`TrxID: ${payout.transactionId || "Pending"}`, 112, cardY + 23.4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  if (payout.adminSenderAccount) {
    doc.text(`Sender: ${payout.adminSenderAccount}`, 112, cardY + 28.5);
  } else if (payout.processedBy) {
    doc.text(`Processed By: ${payout.processedBy}`, 112, cardY + 28.5);
  }

  // Highlighted Total Paid Box
  let y = cardY + cardH + 6;
  doc.setFillColor(...emeraldBg);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(14, y, 182, 16, 2.5, 2.5, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(21, 128, 61);
  drawSmartText(doc, "পরিশোধকৃত মোট টাকা (Net Paid Amount)", 19, y + 9.5, {
    fontSizePt: 10,
    fontStyle: "bold",
    color: [21, 128, 61],
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...emerald);
  doc.text(`BDT ${amount.toLocaleString()} Tk`, 191, y + 10.5, { align: "right" });

  y += 22;

  // Linked Orders Breakdown Table
  const validOrders = Array.isArray(orders) ? orders : [];
  const fallbackNumbers = Array.isArray(payout.paidOrderNumbers) ? payout.paidOrderNumbers : [];

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...darkNavy);
  doc.text(
    `INCLUDED ORDERS BREAKDOWN (${validOrders.length || fallbackNumbers.length})`,
    14,
    y
  );
  y += 4;

  if (validOrders.length > 0) {
    // Table Header (detailed Order-by-Order Pathao Delivery + 1% COD + Extra Fee breakdown)
    doc.setFillColor(15, 23, 42);
    doc.rect(14, y, 182, 7.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.1);
    doc.setTextColor(255, 255, 255);
    doc.text("#", 16, y + 5.1);
    doc.text("Order ID & Consignment", 22, y + 5.1);
    doc.text("COD", 88, y + 5.1, { align: "right" });
    doc.text("Buy+BaseDel", 116, y + 5.1, { align: "right" });
    doc.text("Pathao (Del+1%COD)", 153, y + 5.1, { align: "right" });
    doc.text("Extra(-)", 172, y + 5.1, { align: "right" });
    doc.text("Net Paid", 194, y + 5.1, { align: "right" });
    y += 7.5;

    let sumCod = 0;
    let sumBaseCost = 0;
    let sumBaseDel = 0;
    let sumPathao = 0;
    let sumProfit = 0;
    let sumExtraFee = 0;
    let sumGross = 0;

    validOrders.forEach((ord, idx) => {
      if (y > 246) {
        doc.addPage();
        y = 18;
      }

      const rd = ord.resellerDetails || {};
      const cd = ord.courierDetails || {};
      const cod = Number(ord.customerCodAmount ?? rd.customerCodAmount ?? ord.total ?? 0);
      const baseCost = Number(ord.baseCost ?? rd.baseCost ?? ord.subtotal ?? 0);
      const delFee = Number(ord.deliveryFee ?? rd.deliveryFee ?? ord.deliveryCharge ?? 0);
      const pDel = Number(ord.pathaoDeliveryFee ?? rd.pathaoDeliveryFee ?? cd.pathaoDeliveryFee ?? 0);
      const pCod = Number(ord.pathaoCodFee ?? rd.pathaoCodFee ?? cd.pathaoCodFee ?? 0);
      const pTotal = Number(ord.pathaoTotalCharge ?? cd.pathaoTotalCharge ?? (pDel + pCod)) || 0;
      const extraFee = Number(ord.extraCourierFee ?? rd.extraCourierFee ?? cd.extraCourierDeduction ?? 0);
      const profit = Number(ord.resellerProfit ?? rd.resellerProfit ?? 0);
      const gross = Number(ord.grossProfit ?? rd.grossProfit ?? (profit + extraFee));
      const wt = Number(ord.chargedWeightKg ?? cd.chargedWeightKg ?? 0);
      const cid = ord.consignmentId || cd.consignmentId || cd.trackingCode || "";

      sumCod += cod;
      sumBaseCost += baseCost;
      sumBaseDel += delFee;
      sumPathao += pTotal;
      sumProfit += profit;
      sumExtraFee += extraFee;
      sumGross += gross;

      const rowH = 12;
      const rowFill = idx % 2 === 0 ? [255, 255, 255] : [248, 250, 252];
      doc.setFillColor(...rowFill);
      doc.rect(14, y, 182, rowH, "F");
      doc.setDrawColor(...borderLine);
      doc.line(14, y + rowH, 196, y + rowH);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.4);
      doc.setTextColor(...darkNavy);
      doc.text(String(idx + 1), 16, y + 4.8);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(2, 132, 199);
      doc.text(String(ord.orderNumber || ""), 22, y + 4.5);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(...muted);
      const metaLine = `${new Date(ord.createdAt || Date.now()).toLocaleDateString("en-GB")}${cid ? ` | ${cid}` : ""}${wt > 0.5 ? ` | ${wt}kg` : ""}`;
      doc.text(metaLine.slice(0, 38), 22, y + 8.1);

      if (extraFee > 0) {
        doc.setTextColor(...primaryRose);
        doc.setFontSize(6.3);
        doc.text(
          `Reason: Pathao ${pDel}+${pCod}(COD)=${pTotal}Tk vs Base ${delFee}Tk (Cut -${extraFee}Tk from Gross ${gross}Tk)`,
          22,
          y + 11.0
        );
      }

      doc.setFontSize(7.5);
      doc.setTextColor(...darkNavy);
      doc.text(`${cod}`, 88, y + 5.2, { align: "right" });

      doc.setTextColor(...muted);
      doc.text(`${baseCost}+${delFee}`, 116, y + 5.2, { align: "right" });

      if (pTotal > 0) {
        doc.setFontSize(7.1);
        doc.text(`${pDel}+${pCod}=${pTotal}`, 153, y + 5.2, { align: "right" });
      } else {
        doc.text("Standard", 153, y + 5.2, { align: "right" });
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(...(extraFee > 0 ? primaryRose : muted));
      doc.text(extraFee > 0 ? `-${extraFee}` : "0", 172, y + 5.2, { align: "right" });

      doc.setTextColor(...emerald);
      doc.text(`${profit} Tk`, 194, y + 5.2, { align: "right" });

      y += rowH;
    });

    // Summary Box
    doc.setFillColor(...blushBg);
    doc.rect(14, y, 182, 13, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor(...darkNavy);
    doc.text(
      `Totals -> COD: ${sumCod.toLocaleString()} Tk | Buy: ${sumBaseCost.toLocaleString()} Tk | BaseDel: ${sumBaseDel.toLocaleString()} Tk | Pathao: ${sumPathao.toLocaleString()} Tk`,
      17,
      y + 4.8
    );
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    if (sumExtraFee > 0) {
      doc.text(
        `Gross Profit: ${sumGross.toLocaleString()} Tk   |   Extra Courier Cut (COD 1% / Weight): -${sumExtraFee.toLocaleString()} Tk`,
        17,
        y + 9.8
      );
    }
    doc.setFontSize(8.8);
    doc.setTextColor(...primaryRose);
    doc.text("Net Paid:", 169, y + 9.8, { align: "right" });
    doc.setTextColor(...emerald);
    doc.text(`${sumProfit.toLocaleString()} Tk`, 194, y + 9.8, { align: "right" });
    y += 16;
  } else if (fallbackNumbers.length > 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(...borderLine);
    const wrapped = splitSmartText(doc, `Order IDs: ${fallbackNumbers.join(", ")}`, 174, { fontSizePt: 8.5 });
    const boxH = Math.max(11, wrapped.length * 4.5 + 5);
    doc.roundedRect(14, y, 182, boxH, 2, 2, "FD");
    drawSmartText(doc, `Order IDs: ${fallbackNumbers.join(", ")}`, 18, y + 6.5, {
      fontSizePt: 8.5,
      maxWidthMm: 174,
      color: darkNavy,
    });
    y += boxH + 6;
  } else {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(...borderLine);
    doc.roundedRect(14, y, 182, 11, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...muted);
    doc.text("Direct wallet disbursement (settled from reseller available wallet balance).", 18, y + 6.8);
    y += 16;
  }

  if (payout.adminNote || payout.note) {
    const noteText = String(payout.adminNote || payout.note || "").trim();
    if (noteText) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(...muted);
      drawSmartText(doc, `Note: ${noteText}`, 14, y + 3, { fontSizePt: 8, maxWidthMm: 182, color: muted });
      y += 10;
    }
  }

  // Footer with QR Verification & LIORA Stamp
  const footerY = Math.max(y + 10, 252);
  if (footerY > 270) {
    doc.addPage();
  }
  const fY = footerY > 270 ? 245 : footerY;

  try {
    const qrDataUrl = await QRCode.toDataURL("https://www.liorabeautyandwear.com/reseller", {
      width: 140,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    doc.addImage(qrDataUrl, "PNG", 14, fY, 20, 20);
  } catch {
    // Ignore QR fallback
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...darkNavy);
  doc.text("Verified Electronic Money Receipt", 38, fY + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(...muted);
  doc.text("This payout invoice is digitally generated by LIORA Beauty & Wear Accounts.", 38, fY + 11);
  doc.text("No physical signature is required. Scan QR to open your Reseller Portal.", 38, fY + 15.5);

  // Stamp Box on Right
  doc.setDrawColor(...(isPaid ? emerald : primaryRose));
  doc.setLineWidth(0.7);
  doc.roundedRect(154, fY + 2, 42, 14, 2, 2, "D");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...(isPaid ? emerald : primaryRose));
  doc.text(isPaid ? "LIORA VERIFIED" : "PENDING", 175, fY + 10.2, { align: "center" });

  doc.save(`LIORA-Payout-${receiptNo}.pdf`);
}
