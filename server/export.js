import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

const NAVY = '#0A1428';
const GOLD = '#C9A227';
const INK = '#111827';
const MUTED = '#6B7280';

export const CATEGORY_LABELS = {
  suspicious: 'Suspicious Activity',
  incident: 'Incident',
  accident: 'Accident',
  vip: 'VIP Security Observation',
  equipment: 'Equipment Problem',
  handover: 'Shift Handover',
  general: 'General Duty Report',
};

const PRIORITY_LABELS = { low: 'Low', normal: 'Normal', high: 'High', critical: 'Critical' };
const STATUS_LABELS = {
  submitted: 'Submitted',
  reviewed: 'Reviewed',
  action_required: 'Action Required',
  closed: 'Closed',
};

function fmt(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function buildReportPdf(reports, meta = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const pageWidth = doc.page.width - 84;

      doc.rect(0, 0, doc.page.width, 96).fill(NAVY);
      doc.fillColor(GOLD).font('Helvetica-Bold').fontSize(19).text('HOTEL SECURITY COMMAND', 42, 32);
      doc
        .fillColor('#E5E7EB')
        .font('Helvetica')
        .fontSize(9.5)
        .text(`${meta.hotelName || 'Grand Meridian Hotel'} — Duty Report Register`, 42, 58);
      doc
        .fillColor('#9CA3AF')
        .fontSize(8)
        .text(`Generated ${fmt(meta.generatedAt || new Date().toISOString())} by ${meta.generatedBy || 'Security Admin'}`, 42, 72);

      doc.fillColor(INK).moveDown(3.4);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(INK)
        .text(`${reports.length} report${reports.length === 1 ? '' : 's'}`, 42, 118, { continued: true })
        .font('Helvetica')
        .fillColor(MUTED)
        .text(`   ${meta.rangeLabel || 'All dates'}`);

      let y = 142;
      for (const report of reports) {
        const details = String(report.details || '');
        const detailHeight = doc.heightOfString(details, { width: pageWidth - 24, align: 'left' });
        const blockHeight = 74 + detailHeight;
        if (y + blockHeight > doc.page.height - 70) {
          doc.addPage();
          y = 56;
        }
        doc.rect(42, y, pageWidth, blockHeight).fillAndStroke('#F8FAFC', '#E2E8F0');
        doc.rect(42, y, 4, blockHeight).fill(GOLD);

        doc
          .fillColor(NAVY)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(report.title || 'Duty report', 56, y + 12, { width: pageWidth - 140 });
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(MUTED)
          .text(
            `${report.report_date}  •  ${report.shift || 'General'}  •  ${CATEGORY_LABELS[report.category] || report.category}`,
            56,
            y + 30,
          );
        doc
          .fillColor(INK)
          .font('Helvetica')
          .fontSize(9)
          .text(
            `Guard: ${report.full_name || '—'} (${report.staff_id || 'no staff ID'})   Priority: ${
              PRIORITY_LABELS[report.priority] || report.priority
            }   Status: ${STATUS_LABELS[report.status] || report.status}`,
            56,
            y + 44,
            { width: pageWidth - 24 },
          );
        doc.fillColor('#374151').fontSize(9).text(details.slice(0, 2000), 56, y + 62, { width: pageWidth - 24 });
        if (report.review_note) {
          doc
            .fillColor('#7C2D12')
            .fontSize(8.5)
            .text(`Admin note: ${String(report.review_note).slice(0, 400)}`, 56, y + 62 + detailHeight, {
              width: pageWidth - 24,
            });
        }
        y += blockHeight + 12;
      }

      if (!reports.length) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(11).text('No reports matched the selected filters.', 42, 160);
      }

      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i += 1) {
        doc.switchToPage(range.start + i);
        doc
          .fillColor('#9CA3AF')
          .font('Helvetica')
          .fontSize(7.5)
          .text(
            `HOTEL SECURITY COMMAND — confidential security document — page ${i + 1} of ${range.count}`,
            42,
            doc.page.height - 40,
            { width: pageWidth, align: 'center' },
          );
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export async function buildReportXlsx(reports, meta = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HOTEL SECURITY COMMAND';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('Duty Reports', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  sheet.mergeCells('A1:M1');
  const title = sheet.getCell('A1');
  title.value = `HOTEL SECURITY COMMAND — ${meta.hotelName || 'Grand Meridian Hotel'} Duty Reports`;
  title.font = { bold: true, size: 14, color: { argb: 'FF0A1428' } };
  sheet.getCell('A2').value = `Generated ${fmt(meta.generatedAt || new Date().toISOString())} by ${meta.generatedBy || 'Security Admin'} — ${reports.length} report(s)`;
  sheet.getCell('A2').font = { size: 9, color: { argb: 'FF6B7280' } };

  const header = [
    'Date',
    'Shift',
    'Guard',
    'Staff ID',
    'Category',
    'Priority',
    'Title',
    'Details',
    'Status',
    'Submitted (UTC)',
    'Reviewed by',
    'Reviewed at',
    'Admin note',
  ];
  sheet.getRow(3).values = header;
  sheet.getRow(3).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1428' } };
  sheet.getRow(3).height = 20;

  for (const report of reports) {
    sheet.addRow([
      report.report_date,
      report.shift || '',
      report.full_name || '',
      report.staff_id || '',
      CATEGORY_LABELS[report.category] || report.category,
      PRIORITY_LABELS[report.priority] || report.priority,
      report.title,
      report.details,
      STATUS_LABELS[report.status] || report.status,
      fmt(report.created_at),
      report.reviewed_by_name || '',
      report.reviewed_at ? fmt(report.reviewed_at) : '',
      report.review_note || '',
    ]);
  }

  sheet.columns = [
    { width: 12 },
    { width: 12 },
    { width: 22 },
    { width: 12 },
    { width: 22 },
    { width: 10 },
    { width: 34 },
    { width: 60 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 30 },
  ];
  sheet.eachRow((row, index) => {
    if (index > 3) row.alignment = { vertical: 'top', wrapText: true };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
