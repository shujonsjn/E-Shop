// Printable delivery invoice for an order. Opened in a separate window so the
// admin panel layout, tables and styles never leak into the printed page.

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')

const money = (value) => {
  const number = Number(value)
  const safe = Number.isFinite(number) ? number : 0
  return `৳${safe.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
}

const statusLabels = {
  Pending: 'অপেক্ষমাণ',
  Confirmed: 'কনফার্মড',
  Packed: 'প্যাক করা হয়েছে',
  Shipped: 'শিপড',
  'Out for Delivery': 'ডেলিভারির পথে',
  Delivered: 'ডেলিভারি সম্পন্ন',
  Cancelled: 'বাতিল',
}

const paymentLabel = (order) => {
  const method = order?.paymentMethod
  if (!method) return '—'
  return method === 'cod' ? 'ক্যাশ অন ডেলিভারি' : String(method).toUpperCase()
}

const formatDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const buildAddress = (order) => {
  const address = order?.shippingAddress || {}
  return [address.address, address.upazila, address.district, address.division]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ')
}

export const buildInvoiceHtml = (order, settings = {}) => {
  const items = Array.isArray(order?.items) ? order.items : []
  const subtotal = Number.isFinite(Number(order?.subtotal))
    ? Number(order.subtotal)
    : items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1), 0)
  const discount = Number(order?.discount || 0)
  const manualDiscount = Number(order?.manualDiscount || 0)
  const delivery = Number(order?.deliveryCharge || 0)
  const total = Number.isFinite(Number(order?.total))
    ? Number(order.total)
    : subtotal - discount - manualDiscount + delivery

  const shopName = settings.siteName || 'Kinile.com'
  const shopPhone = settings.sitePhone || settings.whatsappNumber || ''
  const shopEmail = settings.siteEmail || ''
  const shopAddress = settings.siteAddress || ''
  const logo = settings.siteLogo || ''
  const address = buildAddress(order)
  const customerName =
    order?.shippingAddress?.fullName || order?.userName || order?.fullName || 'অতিথি'
  const customerPhone =
    order?.shippingAddress?.phone || order?.phone || order?.userPhone || '—'
  const invoiceNo = `INV-${order?.id ?? ''}`
  const orderDate = formatDate(order?.createdAt)

  const itemRows = items.length
    ? items
        .map((item, index) => {
          const quantity = Number(item.quantity || 1)
          const unit = Number(item.price || 0)
          const line = unit * quantity
          const variantParts = [
            item.size ? `সাইজ: ${escapeHtml(item.size)}` : '',
            item.color ? `কালার: ${escapeHtml(item.color)}` : '',
          ].filter(Boolean)
          const variant = variantParts.length ? ` (${variantParts.join(', ')})` : ''
          return `
            <tr>
              <td class="center">${index + 1}</td>
              <td>
                <div class="item-name">${escapeHtml(item.name || 'পণ্য')}${variant}</div>
                ${item.sku ? `<div class="muted">SKU: ${escapeHtml(item.sku)}</div>` : ''}
              </td>
              <td class="center">${quantity}</td>
              <td class="right">${money(unit)}</td>
              <td class="right">${money(line)}</td>
            </tr>`
        })
        .join('')
    : `<tr><td colspan="5" class="center muted">কোনো পণ্য নেই</td></tr>`

  const discountRow =
    discount > 0
      ? `<tr>
           <td>কুপন ছাড়${order?.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</td>
           <td class="right">− ${money(discount)}</td>
         </tr>`
      : ''

  const manualDiscountRow =
    manualDiscount > 0
      ? `<tr>
           <td>ম্যানুয়াল ছাড়${order?.manualDiscountReason ? ` (${escapeHtml(order.manualDiscountReason)})` : ''}</td>
           <td class="right">− ${money(manualDiscount)}</td>
         </tr>`
      : ''

  // The admin note and the note the customer left at checkout are both printed
  // in the note box, labelled so the courier knows who wrote what.
  const noteParts = [
    order?.adminNote
      ? `<div class="note">${escapeHtml(order.adminNote)}</div>`
      : '',
    order?.orderNotes
      ? `<div class="note note-customer"><span class="muted">কাস্টমারের নোট:</span><br />${escapeHtml(order.orderNotes)}</div>`
      : '',
  ].filter(Boolean)
  const noteHtml = noteParts.length ? noteParts.join('') : '<p class="muted">কোনো নোট নেই</p>'

  const paymentRows =
    order?.paymentMethod !== 'cod' && order?.paymentDetails
      ? `<div class="kv"><span>প্রেরকের নম্বর</span><span>${escapeHtml(order.paymentDetails.senderNumber || '—')}</span></div>
         <div class="kv"><span>ট্রানজেকশন আইডি</span><span>${escapeHtml(order.paymentDetails.transactionId || '—')}</span></div>`
      : ''

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(invoiceNo)} — ${escapeHtml(shopName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: 'Hind Siliguri', 'Noto Sans Bengali', 'Segoe UI', Arial, sans-serif;
      color: #111827;
      font-size: 13px;
      line-height: 1.5;
      background: #fff;
    }
    .sheet { max-width: 820px; margin: 0 auto; }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      padding-bottom: 16px;
      border-bottom: 2px solid #111827;
    }
    .brand { display: flex; gap: 12px; align-items: center; }
    .brand img { max-height: 54px; max-width: 160px; object-fit: contain; }
    .brand-name { font-size: 22px; font-weight: 800; line-height: 1.2; }
    .shop-meta { margin-top: 4px; color: #4b5563; font-size: 12px; }
    .doc { text-align: right; flex: 0 0 auto; min-width: 210px; }
    .doc h1 { margin: 0 0 4px; font-size: 19px; letter-spacing: .04em; text-transform: uppercase; white-space: nowrap; }
    .doc .doc-bn { font-size: 14px; font-weight: 700; color: #374151; }
    .doc .muted { margin-top: 2px; }
    .meta {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 16px;
      margin: 18px 0;
    }
    .box { border: 1px solid #d1d5db; border-radius: 8px; padding: 12px 14px; }
    .box h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #6b7280; }
    .box p { margin: 2px 0; }
    .kv {
      display: grid;
      grid-template-columns: minmax(0, auto) minmax(0, 1fr);
      align-items: start;
      gap: 10px;
      padding: 2px 0;
    }
    .kv span:first-child { color: #6b7280; font-size: 12px; }
    .kv span:last-child { font-weight: 600; font-size: 12px; text-align: right; overflow-wrap: anywhere; }
    table { width: 100%; border-collapse: collapse; }
    .items th {
      background: #f3f4f6;
      border-top: 1px solid #d1d5db;
      border-bottom: 1px solid #d1d5db;
      padding: 9px 8px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: .05em;
      color: #4b5563;
    }
    .items td { padding: 9px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
    .item-name { font-weight: 600; }
    .muted { color: #6b7280; font-size: 11px; }
    .center { text-align: center; }
    .right { text-align: right; white-space: nowrap; }
    .totals-wrap { display: flex; justify-content: flex-end; margin-top: 14px; }
    .totals { width: 300px; }
    .totals td { padding: 5px 0; }
    .totals tr.grand td {
      border-top: 2px solid #111827;
      padding-top: 9px;
      font-size: 16px;
      font-weight: 800;
    }
    .pay { margin-top: 18px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .signatures {
      margin-top: 42px;
      display: flex;
      justify-content: space-between;
      gap: 40px;
    }
    .signatures div {
      flex: 1;
      border-top: 1px solid #9ca3af;
      padding-top: 6px;
      text-align: center;
      color: #4b5563;
      font-size: 12px;
    }
    .foot {
      margin-top: 26px;
      padding-top: 10px;
      border-top: 1px dashed #d1d5db;
      text-align: center;
      color: #6b7280;
      font-size: 11px;
    }
    .note { margin-top: 10px; padding: 8px 10px; background: #f9fafb; border-left: 3px solid #9ca3af; }
    .note + .note { margin-top: 6px; }
    .note-customer { border-left-color: #d1d5db; }
    @page { size: A4; margin: 10mm; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
      .sheet { max-width: none; }
      .box, .items tr, .totals tr { break-inside: avoid; }
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .toolbar button {
      border: 0;
      background: #111827;
      color: #fff;
      padding: 9px 16px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
    }
    .toolbar button:hover { background: #374151; }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <button onclick="window.print()">প্রিন্ট করুন</button>
  </div>

  <div class="sheet">
    <div class="top">
      <div class="brand">
        ${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(shopName)}" />` : ''}
        <div>
          <div class="brand-name">${escapeHtml(shopName)}</div>
          <div class="shop-meta">
            ${shopAddress ? `${escapeHtml(shopAddress)}<br />` : ''}
            ${shopPhone ? `মোবাইল: ${escapeHtml(shopPhone)}` : ''}
            ${shopPhone && shopEmail ? ' • ' : ''}
            ${shopEmail ? `ইমেইল: ${escapeHtml(shopEmail)}` : ''}
          </div>
        </div>
      </div>
      <div class="doc">
        <h1>Delivery Invoice</h1>
        <div class="doc-bn">ডেলিভারি ইনভয়েস</div>
        <div class="muted">${escapeHtml(invoiceNo)}</div>
      </div>
    </div>

    <div class="meta">
      <div class="box">
        <h2>ডেলিভারি ঠিকানা</h2>
        <p><strong>${escapeHtml(customerName)}</strong></p>
        <p>মোবাইল: ${escapeHtml(customerPhone)}</p>
        ${address ? `<p>${escapeHtml(address)}</p>` : ''}
        ${order?.deliverySlot ? `<p>পছন্দের সময়: ${escapeHtml(order.deliverySlot)}</p>` : ''}
      </div>
      <div class="box">
        <h2>অর্ডার তথ্য</h2>
        <div class="kv"><span>ইনভয়েস নম্বর</span><span>${escapeHtml(invoiceNo)}</span></div>
        <div class="kv"><span>অর্ডার নম্বর</span><span>#${escapeHtml(order?.id ?? '')}</span></div>
        <div class="kv"><span>তারিখ</span><span>${escapeHtml(orderDate)}</span></div>
        <div class="kv"><span>স্ট্যাটাস</span><span>${escapeHtml(statusLabels[order?.status] || order?.status || '—')}</span></div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th style="width:42px">#</th>
          <th>পণ্যের নাম</th>
          <th style="width:70px">পরিমাণ</th>
          <th style="width:110px">একক দাম</th>
          <th style="width:120px">মোট</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div class="totals-wrap">
      <table class="totals">
        <tr><td>সাবটোটাল</td><td class="right">${money(subtotal)}</td></tr>
        ${discountRow}
        ${manualDiscountRow}
        <tr><td>ডেলিভারি চার্জ</td><td class="right">${money(delivery)}</td></tr>
        <tr class="grand"><td>সর্বমোট</td><td class="right">${money(total)}</td></tr>
      </table>
    </div>

    <div class="pay">
      <div class="box">
        <h2>পেমেন্ট</h2>
        <div class="kv"><span>মেথড</span><span>${escapeHtml(paymentLabel(order))}</span></div>
        ${paymentRows}
        <div class="kv"><span>পরিশোধযোগ্য</span><span>${money(total)}</span></div>
      </div>
      <div class="box">
        <h2>নোট</h2>
        ${noteHtml}
      </div>
    </div>

    <div class="signatures">
      <div>কাস্টমারের স্বাক্ষর</div>
      <div>ডেলিভারি প্রতিনিধি</div>
      <div>অনুমোদিত স্বাক্ষর</div>
    </div>

    <div class="foot">
      ধন্যবাদ ${escapeHtml(shopName)} থেকে কেনাকাটার জন্য। পণ্য গ্রহণের সময় এই ইনভয়েসটি সংরক্ষণ করুন।
    </div>
  </div>

  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 250);
    });
  </script>
</body>
</html>`
}

export const printDeliveryInvoice = (order, settings = {}) => {
  const win = window.open('', '_blank', 'width=900,height=720')
  if (!win) return false
  win.document.open()
  win.document.write(buildInvoiceHtml(order, settings))
  win.document.close()
  return true
}
