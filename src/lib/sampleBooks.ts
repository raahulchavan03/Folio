// Zero-dependency valid PDF 1.4 generator that builds gorgeous multi-page sample books
// stored in IndexedDB exactly like user-uploaded PDFs (complete with cover art, real
// selectable serif/sans text, headers, margins, and rich vocabulary for AI tools).

import type { BookRecord } from '../types';
import { extractBookInfo } from './pdf';

interface SamplePageDef {
  section?: string;
  title?: string;
  paragraphs: string[];
  folio: string;
}

interface SampleBookSpec {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  edition: string;
  fileName: string;
  coverBg: [number, number, number]; // 0..1 RGB
  coverAccent: [number, number, number];
  coverText: [number, number, number];
  coverRule: [number, number, number];
  motif: 'sun' | 'arch' | 'waves';
  pages: SamplePageDef[];
}

function escapePdfText(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2014]/g, '--')
    .replace(/[\u2013]/g, '-')
    .replace(/\u2026/g, '...');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function rgb(c: [number, number, number]): string {
  return `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`;
}

function buildCoverStream(spec: SampleBookSpec, W: number, H: number): string {
  const cmds: string[] = [];
  // Warm cloth background
  cmds.push(`${rgb(spec.coverBg)} rg 0 0 ${W} ${H} re f`);

  // Subtle recessed border frame
  cmds.push(`${rgb(spec.coverRule)} RG 0.9 w 30 30 ${W - 60} ${H - 60} re S`);
  cmds.push(`${rgb(spec.coverRule)} RG 0.35 w 36 36 ${W - 72} ${H - 72} re S`);

  // Decorative geometric emblem on cover
  if (spec.motif === 'sun') {
    // Stylized matte foil sun & horizon arches
    cmds.push(`${rgb(spec.coverAccent)} rg`);
    // Circle approximation using Bezier curves
    const cx = W / 2, cy = 225, r = 64;
    const k = 0.55228475 * r;
    cmds.push(`${cx} ${cy + r} m`);
    cmds.push(`${cx + k} ${cy + r} ${cx + r} ${cy + k} ${cx + r} ${cy} c`);
    cmds.push(`${cx + r} ${cy - k} ${cx + k} ${cy - r} ${cx} ${cy - r} c`);
    cmds.push(`${cx - k} ${cy - r} ${cx - r} ${cy - k} ${cx - r} ${cy} c`);
    cmds.push(`${cx - r} ${cy + k} ${cx - k} ${cy + r} ${cx} ${cy + r} c f`);

    // Subtle concentric ring
    cmds.push(`${rgb(spec.coverRule)} RG 0.8 w`);
    const r2 = 82, k2 = 0.55228475 * r2;
    cmds.push(`${cx} ${cy + r2} m`);
    cmds.push(`${cx + k2} ${cy + r2} ${cx + r2} ${cy + k2} ${cx + r2} ${cy} c`);
    cmds.push(`${cx + r2} ${cy - k2} ${cx + k2} ${cy - r2} ${cx} ${cy - r2} c`);
    cmds.push(`${cx - k2} ${cy - r2} ${cx - r2} ${cy - k2} ${cx - r2} ${cy} c`);
    cmds.push(`${cx - r2} ${cy + k2} ${cx - k2} ${cy + r2} ${cx} ${cy + r2} c S`);

    // Horizon band
    cmds.push(`${rgb(spec.coverBg)} rg ${cx - 95} ${cy - 86} 190 78 re f`);
    cmds.push(`${rgb(spec.coverRule)} RG 0.8 w ${cx - 95} ${cy - 8} m ${cx + 95} ${cy - 8} l S`);
    cmds.push(`${rgb(spec.coverRule)} RG 0.5 w ${cx - 65} ${cy - 20} m ${cx + 65} ${cy - 20} l S`);
    cmds.push(`${rgb(spec.coverRule)} RG 0.4 w ${cx - 38} ${cy - 32} m ${cx + 38} ${cy - 32} l S`);
  } else if (spec.motif === 'arch') {
    // Minimal architectural portal
    const cx = W / 2, bottom = 152, aw = 66, ah = 112;
    cmds.push(`${rgb(spec.coverAccent)} rg`);
    cmds.push(`${cx - aw} ${bottom} m ${cx - aw} ${bottom + ah - aw} l`);
    const k = 0.55228475 * aw;
    cmds.push(`${cx - aw} ${bottom + ah - aw + k} ${cx - k} ${bottom + ah} ${cx} ${bottom + ah} c`);
    cmds.push(`${cx + k} ${bottom + ah} ${cx + aw} ${bottom + ah - aw + k} ${cx + aw} ${bottom + ah - aw} c`);
    cmds.push(`${cx + aw} ${bottom} l h f`);

    // Inner recessed doorway arch
    const iw = 38, ih = 82;
    const ki = 0.55228475 * iw;
    cmds.push(`${rgb(spec.coverBg)} rg`);
    cmds.push(`${cx - iw} ${bottom} m ${cx - iw} ${bottom + ih - iw} l`);
    cmds.push(`${cx - iw} ${bottom + ih - iw + ki} ${cx - ki} ${bottom + ih} ${cx} ${bottom + ih} c`);
    cmds.push(`${cx + ki} ${bottom + ih} ${cx + iw} ${bottom + ih - iw + ki} ${cx + iw} ${bottom + ih - iw} c`);
    cmds.push(`${cx + iw} ${bottom} l h f`);

    // Plinth steps
    cmds.push(`${rgb(spec.coverRule)} RG 0.9 w`);
    cmds.push(`${cx - 98} ${bottom} m ${cx + 98} ${bottom} l S`);
    cmds.push(`${cx - 82} ${bottom - 10} m ${cx + 82} ${bottom - 10} l S`);
  } else {
    // Harmonic botanical wave lines
    cmds.push(`${rgb(spec.coverAccent)} RG 1.4 w`);
    for (let i = 0; i < 6; i++) {
      const y = 172 + i * 16;
      const amp = 12 + (i % 3) * 4;
      cmds.push(`86 ${y} m 145 ${y + amp} 210 ${y - amp} 265 ${y + amp * 0.6} c 315 ${y + amp} 348 ${y - amp * 0.5} 372 ${y} c S`);
    }
  }

  // Edition eyebrow
  cmds.push(`BT /F2 9 Tf ${rgb(spec.coverRule)} rg 1 0 0 1 60 ${H - 88} Tm (${escapePdfText(spec.edition.toUpperCase())}) Tj ET`);

  // Decorative divider
  cmds.push(`${rgb(spec.coverRule)} RG 0.6 w 60 ${H - 102} m ${W - 60} ${H - 102} l S`);

  // Title lines
  const titleLines = wrapLines(spec.title, 15);
  let ty = H - 156;
  for (const line of titleLines) {
    cmds.push(`BT /F1 36 Tf ${rgb(spec.coverText)} rg 1 0 0 1 60 ${ty} Tm (${escapePdfText(line)}) Tj ET`);
    ty -= 42;
  }

  // Subtitle
  const subLines = wrapLines(spec.subtitle, 42);
  let sy = ty - 6;
  for (const line of subLines) {
    cmds.push(`BT /F3 13 Tf ${rgb(spec.coverRule)} rg 1 0 0 1 60 ${sy} Tm (${escapePdfText(line)}) Tj ET`);
    sy -= 18;
  }

  // Author footer
  cmds.push(`${rgb(spec.coverRule)} RG 0.5 w 60 88 m ${W - 60} 88 l S`);
  cmds.push(`BT /F2 11 Tf ${rgb(spec.coverText)} rg 1 0 0 1 60 64 Tm (${escapePdfText(spec.author.toUpperCase())}) Tj ET`);

  return cmds.join('\n');
}

function buildInteriorStream(page: SamplePageDef, bookTitle: string, W: number, H: number): string {
  const cmds: string[] = [];

  // Warm uncoated rag paper tint baked into the page
  cmds.push(`0.972 0.955 0.922 rg 0 0 ${W} ${H} re f`);

  // Running header
  cmds.push(`BT /F2 7.5 Tf 0.45 0.40 0.35 rg 1 0 0 1 54 ${H - 46} Tm (${escapePdfText(bookTitle.toUpperCase())}) Tj ET`);
  if (page.section) {
    cmds.push(`BT /F3 8.5 Tf 0.48 0.42 0.36 rg 1 0 0 1 ${W - 180} ${H - 46} Tm (${escapePdfText(page.section)}) Tj ET`);
  }
  cmds.push(`0.82 0.78 0.72 RG 0.5 w 54 ${H - 56} m ${W - 54} ${H - 56} l S`);

  let y = H - 102;

  if (page.title) {
    cmds.push(`BT /F1 21 Tf 0.16 0.14 0.12 rg 1 0 0 1 54 ${y} Tm (${escapePdfText(page.title)}) Tj ET`);
    y -= 18;
    cmds.push(`0.70 0.56 0.42 RG 1.2 w 54 ${y} m 108 ${y} l S`);
    y -= 28;
  }

  for (let pIdx = 0; pIdx < page.paragraphs.length; pIdx++) {
    const para = page.paragraphs[pIdx];
    const lines = wrapLines(para, 58);
    for (const line of lines) {
      if (y < 76) break;
      cmds.push(`BT /F1 11.2 Tf 0.18 0.15 0.13 rg 1 0 0 1 54 ${y} Tm (${escapePdfText(line)}) Tj ET`);
      y -= 17.5;
    }
    y -= 10;
  }

  // Footer folio
  cmds.push(`BT /F2 8.5 Tf 0.48 0.42 0.36 rg 1 0 0 1 ${W / 2 - 8} 38 Tm (${escapePdfText(page.folio)}) Tj ET`);

  return cmds.join('\n');
}

function generatePdfBytes(spec: SampleBookSpec): ArrayBuffer {
  const W = 456;
  const H = 612;

  // Objects layout:
  // 1: Catalog
  // 2: Pages
  // 3: Info
  // 4: Font /F1 Times-Roman
  // 5: Font /F2 Helvetica
  // 6: Font /F3 Times-Italic
  // For each page i (cover + interior): Page obj + Content obj

  const totalPages = 1 + spec.pages.length;
  const objects: string[] = [];
  const kids: string[] = [];

  const firstPageObjNum = 7;
  for (let i = 0; i < totalPages; i++) {
    kids.push(`${firstPageObjNum + i * 2} 0 R`);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [ ${kids.join(' ')} ] /Count ${totalPages} >>\nendobj\n`);
  objects.push(
    `3 0 obj\n<< /Title (${escapePdfText(spec.title)}) /Author (${escapePdfText(spec.author)}) >>\nendobj\n`
  );
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj\n`);
  objects.push(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objects.push(`6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>\nendobj\n`);

  const streams = [
    buildCoverStream(spec, W, H),
    ...spec.pages.map((p) => buildInteriorStream(p, spec.title, W, H)),
  ];

  streams.forEach((stream, idx) => {
    const pageNum = firstPageObjNum + idx * 2;
    const contentNum = pageNum + 1;
    const length = new TextEncoder().encode(stream).length;
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`
    );
    objects.push(`${contentNum} 0 obj\n<< /Length ${length} >>\nstream\n${stream}\nendstream\nendobj\n`);
  });

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  let offset = 0;

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const headerBytes = encoder.encode(header);
  parts.push(headerBytes);
  offset += headerBytes.length;

  const xrefOffsets: number[] = [0];
  for (const obj of objects) {
    xrefOffsets.push(offset);
    const bytes = encoder.encode(obj);
    parts.push(bytes);
    offset += bytes.length;
  }

  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(xrefOffsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  parts.push(encoder.encode(xref));

  const totalLength = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(totalLength);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out.buffer;
}

const SAMPLE_SPECS: SampleBookSpec[] = [
  {
    id: 'sample-paper-and-light',
    title: 'On Paper & Light',
    subtitle: 'Notes on uncoated grain, typographic rhythm, and the quiet solace of reading.',
    author: 'Clara Lindholm',
    edition: 'Monograph No. 04',
    fileName: 'On Paper & Light.pdf',
    coverBg: [0.16, 0.23, 0.21], // deep forest linen
    coverAccent: [0.83, 0.67, 0.42], // warm brass sun
    coverText: [0.95, 0.92, 0.85], // ivory foil
    coverRule: [0.76, 0.69, 0.56],
    motif: 'sun',
    pages: [
      {
        section: 'Chapter I',
        title: 'The Grain of Silence',
        folio: '1',
        paragraphs: [
          'True reading begins before the first sentence is deciphered. It begins with the tactile warmth of uncoated paper yielding slightly beneath the thumb, scattering daylight softly rather than reflecting it back like a sheet of polished glass.',
          'Paper makers speak of tooth, opacity, and bulk. A sheet with gentle tooth holds ink near its surface fibers, lending every serif a subtle organic halo. This imperfection is precisely why the human eye lingers happily across a printed page for hours without fatigue.',
          'Digital glass, by contrast, emits its own glare. When we soften a screen with warm rag tones, subtle grain, and faithful spine shadows, we restore a visual truce between light and attention. The page stops demanding and begins inviting.',
        ],
      },
      {
        section: 'Chapter I',
        title: 'Proportional Serenity',
        folio: '2',
        paragraphs: [
          'Jan Tschichold argued that generous margins are not wasted paper; they are the frame that lets language breathe. A thumb needs a quiet sanctuary where it can hold a volume steady without obscuring a single syllable.',
          'When two pages sit side by side across a stitched gutter, they behave as a single composition. The inner margins meet like paired colonnades, while the outer margins open outward toward the room around the reader.',
          'Notice how rhythm governs comprehension. Between sixty and sixty-six characters per line, the eye sweeps effortlessly from margin to margin, gathering entire phrases in a handful of serene saccades.',
        ],
      },
      {
        section: 'Chapter II',
        title: 'Shadows That Anchor',
        folio: '3',
        paragraphs: [
          'A flat rectangle floats nowhere in particular. A bound book, however, inhabits gravity. Its center gutter gathers a velvet crease of ambient shadow, reminding us that hundreds of leaves are gathered together under linen thread.',
          'When you turn a leaf, sound arrives before sight catches up: the whisper of cotton fibers brushing free from the stack, a brief arc through still air, and the muted sigh of the page settling flat.',
          'These sensory cues operate beneath conscious thought, turning reading from passive scrolling into spatial memory. We remember that an insight rested near the lower corner of a left-hand page, two inches from the spine.',
        ],
      },
      {
        section: 'Chapter II',
        title: 'Marginalia & Memory',
        folio: '4',
        paragraphs: [
          'To annotate a page is to converse across time. An underlined phrase becomes a quiet lantern left behind for a future self returning months later, startled by what once felt urgent or luminous.',
          'In modern reading rooms, curiosity no longer requires interrupting the spell with a distant shelf of dictionaries. A thoughtful contextual definition appears directly beside the word, respecting the fragile silence of concentration.',
          'Good tools remain invisible until invited. Whether summarizing a dense spread or illuminating an archaic verb, the finest companion whispers rather than shouts.',
        ],
      },
      {
        section: 'Afterword',
        title: 'Reading as Architecture',
        folio: '5',
        paragraphs: [
          'Every library is a refuge constructed from patience. Whether walnut shelves line a sunlit study or glow gently behind glass at midnight, the promise remains identical: here, ideas wait without haste.',
          'Pick up a volume. Feel its modest weight lift from the timber shelf. Swing the cover wide and let the outside clamor fall politely away.',
        ],
      },
    ],
  },
  {
    id: 'sample-quiet-architecture',
    title: 'The Quiet Architecture',
    subtitle: 'Essays on warm timber, northern light, and enduring rooms built for thought.',
    author: 'Henrik Solberg',
    edition: 'Collected Essays',
    fileName: 'The Quiet Architecture.pdf',
    coverBg: [0.47, 0.25, 0.17], // terracotta walnut cloth
    coverAccent: [0.92, 0.85, 0.72], // warm limestone
    coverText: [0.96, 0.92, 0.85],
    coverRule: [0.82, 0.70, 0.57],
    motif: 'arch',
    pages: [
      {
        section: 'Essay I',
        title: 'Timber & Patina',
        folio: '1',
        paragraphs: [
          'Unlike synthetic laminates that only degrade with age, oiled walnut and white oak gather dignity through contact. Every brushed sleeve and resting palm leaves an imperceptible polish, recording decades of quiet companionship.',
          'When architects design bookshelves, they weigh more than load tolerances. A deep beveled lip casts a gentle horizontal cadence across a room, anchoring colorful spines within a calm geometry of shadow.',
          'Warm materials temper acoustic harshness as well. Timber scatters high frequencies instead of bouncing them sharply, lending old libraries their unmistakable hush.',
        ],
      },
      {
        section: 'Essay II',
        title: 'Oblique Daylight',
        folio: '2',
        paragraphs: [
          'Direct noon sunlight flatters few surfaces, yet late afternoon light entering obliquely reveals the hidden topography of every room: lime plaster, linen curtains, and the subtle curve of an open book.',
          'Nordic builders long understood how to catch winter radiance using splayed window reveals and matte surfaces. By diffusing glare rather than battling it, a modest room feels expansive throughout the day.',
          'The best reading chair never sits under a bare bulb. It rests beside a quiet wash of warm illumination angled softly over the left shoulder.',
        ],
      },
      {
        section: 'Essay III',
        title: 'The Threshold',
        folio: '3',
        paragraphs: [
          'Every memorable space relies on a deliberate threshold: a narrow entry that compresses attention before opening generously into a calm hall. That transition primes the senses for stillness.',
          'Opening a hardcover book mirrors this architectural gesture. You leave the crowded shelf, step into the quiet interval of the endpapers, and arrive upon the first sunlit spread.',
        ],
      },
      {
        section: 'Essay IV',
        title: 'Small Rituals',
        folio: '4',
        paragraphs: [
          'Craft reveals itself in hinges, chamfers, and tolerances measured in millimeters. Humans instinctively trust objects whose weight and motion answer expectation without rattle or haste.',
          'When software honors these physical rhythms, it stops behaving like an appliance and begins feeling like a cherished instrument kept within arm\'s reach.',
        ],
      },
      {
        section: 'Epilogue',
        title: 'Rooms That Endure',
        folio: '5',
        paragraphs: [
          'We rarely fall in love with spectacle; we return to poise. A walnut shelf, a lamp cast in warm amber, and a stack of thoughtfully bound essays ask very little and return a lifetime of clarity.',
        ],
      },
    ],
  },
  {
    id: 'sample-coastal-almanac',
    title: 'Coastal Almanac',
    subtitle: 'Observations on tide rhythms, salt fog, and pelagic cartography.',
    author: 'Miriam Osei',
    edition: 'Field Notes · Vol. II',
    fileName: 'Coastal Almanac.pdf',
    coverBg: [0.15, 0.24, 0.34], // deep maritime indigo
    coverAccent: [0.76, 0.84, 0.88], // sea mist silver
    coverText: [0.95, 0.94, 0.90],
    coverRule: [0.64, 0.74, 0.81],
    motif: 'waves',
    pages: [
      {
        section: 'Spring',
        title: 'Low Water & Glass',
        folio: '1',
        paragraphs: [
          'At spring ebb, the estuary turns translucent. Smooth basalt stones emerge glistening beneath ribbons of kelp, holding miniature archipelagos where barnacles wait patiently for the turning moon.',
          'Cartographers of the eighteenth century relied on sounding lines and patient notebooks, annotating every shoal and submerged ridge in tight iron-gall script.',
          'Even today, reading a nautical chart feels remarkably like studying a poem written in fathoms, bearings, and ephemeral drift arrows.',
        ],
      },
      {
        section: 'Summer',
        title: 'Advection Fog',
        folio: '2',
        paragraphs: [
          'When warm inland air slips across chilled upwelling currents, mist coalesces offshore into a slow luminous wall. It arrives without wind, muffling distant bell buoys into soft bronze pulses.',
          'Along coastal pines, needles comb droplets straight from the drifting vapor, sustaining moss and fern thickets through rainless August afternoons.',
        ],
      },
      {
        section: 'Autumn',
        title: 'Pelagic Wayfinding',
        folio: '3',
        paragraphs: [
          'Long before quartz clocks solved longitude, Polynesian navigators read swell interference patterns through the hulls of wooden canoes. An unseen island bends ocean rhythm miles before a single palm pierces the horizon.',
          'Knowledge embedded in perception outlasts any chart folded carelessly in a pocket.',
        ],
      },
      {
        section: 'Winter',
        title: 'Harbor Stillness',
        folio: '4',
        paragraphs: [
          'December storms sweep the breakwaters clean, leaving bright cedar wrack piled neatly above the wrack line. In the quiet harbor lee, halyards chime softly against aluminum masts while early lantern light warms the chandlery windows.',
        ],
      },
    ],
  },
];

export async function createSampleBooks(): Promise<BookRecord[]> {
  const now = Date.now();
  const records: BookRecord[] = [];

  for (let i = 0; i < SAMPLE_SPECS.length; i++) {
    const spec = SAMPLE_SPECS[i];
    const pdfData = generatePdfBytes(spec);
    const info = await extractBookInfo(pdfData, spec.fileName);
    records.push({
      id: spec.id,
      title: spec.title,
      author: spec.author,
      fileName: spec.fileName,
      pageCount: info.pageCount,
      aspectRatio: info.aspectRatio,
      coverDataUrl: info.coverDataUrl,
      fileSize: pdfData.byteLength,
      lastPage: 1,
      progress: 0,
      createdAt: now - (SAMPLE_SPECS.length - i) * 1000,
      lastOpenedAt: now - (SAMPLE_SPECS.length - i) * 1000,
      isSample: true,
      spineHue: info.spineHue,
      pdfData,
    });
  }

  return records;
}
