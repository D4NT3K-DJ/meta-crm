import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.resolve(__dirname, '..', '..', '..', 'uploads');

const money = (n) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);

function safeHex(color, fallback = '#2563EB') {
  return typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : fallback;
}

/**
 * Resuelve el logotipo a un Buffer SIN realizar peticiones de red (evita SSRF):
 * solo admite data URLs (PNG/JPG) y archivos locales dentro de /uploads.
 * PDFKit no soporta SVG ni WEBP, por lo que esos formatos se omiten.
 */
function resolveLogoBuffer(logoUrl) {
  try {
    if (!logoUrl || typeof logoUrl !== 'string') return null;

    const dataMatch = logoUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
    if (dataMatch) return Buffer.from(dataMatch[2], 'base64');

    if (logoUrl.startsWith('/uploads/')) {
      const resolved = path.resolve(UPLOADS_ROOT, '.' + logoUrl.slice('/uploads'.length));
      if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return null; // path traversal
      if (!/\.(png|jpe?g)$/i.test(resolved)) return null;
      if (fs.existsSync(resolved)) return fs.readFileSync(resolved);
    }
  } catch {
    // Logo opcional: ignorar cualquier error
  }
  return null;
}

/**
 * Genera la cotización como PDF (tamaño carta) y devuelve un Buffer.
 */
export function generateQuotePdf({ quote, organization, contact }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'LETTER', margin: 48 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const primary = safeHex(organization?.primaryColor);
      const brandName = organization?.brandName || organization?.name || 'Cotización';
      const left = doc.page.margins.left;
      const right = doc.page.width - doc.page.margins.right;
      const contentWidth = right - left;

      // Encabezado
      const logo = resolveLogoBuffer(organization?.logoUrl);
      let headerBottom = 48;
      if (logo) {
        try {
          doc.image(logo, left, 48, { fit: [150, 44] });
          headerBottom = 100;
        } catch {
          // Imagen inválida: usar nombre en texto
        }
      }
      if (!logo || headerBottom === 48) {
        doc.fillColor(primary).font('Helvetica-Bold').fontSize(20).text(brandName, left, 52, { width: 300 });
        headerBottom = 84;
      }

      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(18).text('COTIZACIÓN', left, 48, {
        width: contentWidth,
        align: 'right',
      });
      doc.fillColor(primary).fontSize(12).text(quote.quoteNumber, left, 72, { width: contentWidth, align: 'right' });
      doc.fillColor('#64748B').font('Helvetica').fontSize(9);
      doc.text(`Emitida: ${new Date(quote.createdAt || Date.now()).toLocaleDateString('es-VE')}`, left, 90, {
        width: contentWidth,
        align: 'right',
      });
      if (quote.validUntil) {
        doc.text(`Válida hasta: ${new Date(quote.validUntil).toLocaleDateString('es-VE')}`, left, 102, {
          width: contentWidth,
          align: 'right',
        });
      }

      doc
        .moveTo(left, headerBottom + 14)
        .lineTo(right, headerBottom + 14)
        .lineWidth(2)
        .strokeColor(primary)
        .stroke();

      // Cliente
      let y = headerBottom + 30;
      doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8).text('PREPARADO PARA', left, y);
      y += 12;
      const clientName = `${contact?.firstName || ''} ${contact?.lastName || ''}`.trim() || 'Cliente';
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(12).text(clientName, left, y);
      y += 16;
      doc.fillColor('#475569').font('Helvetica').fontSize(9);
      if (contact?.company) {
        doc.text(contact.company, left, y);
        y += 12;
      }
      if (contact?.email) {
        doc.text(contact.email, left, y);
        y += 12;
      }
      if (contact?.phone) {
        doc.text(contact.phone, left, y);
        y += 12;
      }

      // Título
      y += 10;
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(13).text(quote.title, left, y, { width: contentWidth });
      y = doc.y + 12;

      // Tabla de ítems
      const colQty = left + contentWidth * 0.52;
      const colUnit = left + contentWidth * 0.64;
      const colTotal = left + contentWidth * 0.82;

      doc.rect(left, y, contentWidth, 22).fill(primary);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9);
      doc.text('DESCRIPCIÓN', left + 8, y + 7);
      doc.text('CANT.', colQty, y + 7, { width: 50, align: 'right' });
      doc.text('P. UNIT.', colUnit, y + 7, { width: 70, align: 'right' });
      doc.text('TOTAL', colTotal, y + 7, { width: right - colTotal - 8, align: 'right' });
      y += 22;

      const items = Array.isArray(quote.items) ? quote.items : [];
      doc.font('Helvetica').fontSize(9);
      items.forEach((it, idx) => {
        const descHeight = doc.heightOfString(String(it.description || ''), { width: contentWidth * 0.48 });
        const rowH = Math.max(22, descHeight + 12);

        if (y + rowH > doc.page.height - 190) {
          doc.addPage();
          y = doc.page.margins.top;
        }
        if (idx % 2 === 1) doc.rect(left, y, contentWidth, rowH).fill('#F8FAFC');

        doc.fillColor('#0F172A').text(String(it.description || ''), left + 8, y + 6, {
          width: contentWidth * 0.48,
        });
        doc.text(String(it.quantity), colQty, y + 6, { width: 50, align: 'right' });
        doc.text(`$${money(it.unitPrice)}`, colUnit, y + 6, { width: 70, align: 'right' });
        doc.text(`$${money(it.total)}`, colTotal, y + 6, { width: right - colTotal - 8, align: 'right' });
        y += rowH;
      });

      doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor('#CBD5E1').stroke();
      y += 14;

      // Totales
      if (y > doc.page.height - 190) {
        doc.addPage();
        y = doc.page.margins.top;
      }
      const labelX = left + contentWidth * 0.55;
      const valW = right - labelX;
      const line = (label, value, bold = false, color = '#0F172A') => {
        doc.fillColor('#475569').font('Helvetica').fontSize(10).text(label, labelX, y, { width: valW * 0.55 });
        doc
          .fillColor(color)
          .font(bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(bold ? 13 : 10)
          .text(value, labelX, y, { width: valW, align: 'right' });
        y += bold ? 22 : 16;
      };
      line('Subtotal', `$${money(quote.subtotal)}`);
      line(quote.taxRate > 0 ? `IVA (${quote.taxRate}%)` : 'IVA (Exento)', `$${money(quote.taxAmount)}`);
      line('TOTAL USD', `$${money(quote.totalUsd)}`, true, primary);
      if (quote.totalVes != null && quote.exchangeRateBcv) {
        line(`Tasa BCV: ${money(quote.exchangeRateBcv)} Bs/USD`, '');
        line('TOTAL Bs.', `Bs. ${money(quote.totalVes)}`, true, '#0F172A');
      }

      // Condiciones
      if (quote.notes) {
        y += 12;
        if (y > doc.page.height - 120) {
          doc.addPage();
          y = doc.page.margins.top;
        }
        doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8).text('CONDICIONES COMERCIALES', left, y);
        y += 12;
        doc.fillColor('#334155').font('Helvetica').fontSize(9).text(quote.notes, left, y, { width: contentWidth });
      }

      doc
        .fillColor('#94A3B8')
        .font('Helvetica')
        .fontSize(8)
        .text(`${brandName} • Documento generado electrónicamente`, left, doc.page.height - 40, {
          width: contentWidth,
          align: 'center',
        });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
