import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

interface SampleDocSpec {
  filename: string;
  headerBanner: string;
  pages: Array<{
    blocks: Array<{ heading?: string; body: string }>;
  }>;
}

function wrapLines(text: string, maxChars = 84): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars) {
      if (current) lines.push(current.trim());
      current = word;
    } else {
      current = (current ? current + ' ' : '') + word;
    }
  }
  if (current) lines.push(current.trim());
  return lines;
}

export async function buildPdfFromSpec(spec: SampleDocSpec): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 56;

  spec.pages.forEach((pageSpec, idx) => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    let cursorY = pageHeight - 48;

    page.drawText(spec.headerBanner, {
      x: marginX,
      y: cursorY,
      size: 9,
      font: fontRegular,
      color: rgb(0.35, 0.38, 0.45)
    });
    cursorY -= 26;

    for (const block of pageSpec.blocks) {
      if (block.heading) {
        page.drawText(block.heading, {
          x: marginX,
          y: cursorY,
          size: 12,
          font: fontBold,
          color: rgb(0.1, 0.14, 0.22)
        });
        cursorY -= 18;
      }

      for (const line of wrapLines(block.body, 82)) {
        if (cursorY < 64) break;
        page.drawText(line, {
          x: marginX,
          y: cursorY,
          size: 10.5,
          font: fontRegular,
          color: rgb(0.14, 0.16, 0.2)
        });
        cursorY -= 14.5;
      }
      cursorY -= 12;
    }

    page.drawText(`Page ${idx + 1} of ${spec.pages.length}`, {
      x: marginX,
      y: 34,
      size: 9,
      font: fontRegular,
      color: rgb(0.4, 0.42, 0.48)
    });
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export const SAMPLE_LEGAL_SPECS: SampleDocSpec[] = [
  {
    filename: '01-apex-court-constitutional-privacy-judgment.pdf',
    headerBanner: 'EDUCATIONAL SAMPLE JUDGMENT | CONSTITUTIONAL BENCH ARCHIVE',
    pages: [
      {
        blocks: [
          {
            heading: 'IN THE SUPREME COURT OF REPUBLICA - APPELLATE JURISDICTION',
            body: 'Civil Appeal No. 4821 of 2025 | Decided on November 14, 2025. Citizens Digital Rights Forum v. Union Ministry of Communications. Coram: Bench of Five Judges.'
          },
          {
            heading: 'SECTION 1: PROCEDURAL HISTORY AND ISSUES FRAMED',
            body: 'The Appellant challenged administrative directives issued under Section 69B of the Telecommunications Governance Act, 2021 requiring real-time retention of personal metadata without prior judicial authorization. Two primary constitutional issues arise: (1) whether informational privacy forms an intrinsic facet of personal liberty under Article 21; and (2) whether blanket retention satisfies the doctrine of proportionality and procedural due process.'
          }
        ]
      },
      {
        blocks: [
          {
            heading: 'SECTION 2: DOCTRINE OF PROPORTIONALITY AND DUE PROCESS',
            body: 'Under Article 21, any state intrusion into informational privacy must satisfy a four-part proportionality standard: (a) a legitimate statutory aim; (b) rational nexus between the retention mandate and the objective; (c) necessity demonstrating that no less intrusive measure exists; and (d) balancing safeguards against arbitrary surveillance. Blanket metadata retention for 36 months without individualized suspicion fails the necessity prong.'
          },
          {
            heading: 'SECTION 3: HOLDING AND FINAL ORDER',
            body: 'Held that the impugned blanket retention directive is unconstitutional to the extent it lacks independent oversight and strict purpose limitation. The Court directed that any lawful interception or retention order must record written reasons, restrict retention to 180 days unless extended by a judicial oversight committee, and ensure data minimization.'
          }
        ]
      },
      {
        blocks: [
          {
            heading: 'SECTION 4: CONCURRING NOTE ON ALGORITHMIC TRANSPARENCY',
            body: 'In a separate concurring opinion, the Court observed that automated risk scoring deployed by public authorities must preserve audit trails and afford affected citizens a meaningful opportunity of natural justice and explanation before adverse administrative action is taken.'
          }
        ]
      }
    ]
  },
  {
    filename: '02-model-software-licensing-and-data-agreement.pdf',
    headerBanner: 'EDUCATIONAL SAMPLE CONTRACT | MODEL ENTERPRISE MSA',
    pages: [
      {
        blocks: [
          {
            heading: 'MASTER ENTERPRISE SOFTWARE AND AI DATA PROCESSING AGREEMENT',
            body: 'Effective Date: January 15, 2026. This Agreement is entered into by and between LexiCloud Systems Inc. ("Provider") and Northbridge Legal Partners LLP ("Customer").'
          },
          {
            heading: 'CLAUSE 1: DEFINITIONS AND SCOPE OF LICENSE',
            body: 'Provider grants Customer a non-exclusive, non-transferable license during the Subscription Term to access the Hosted Legal Research Platform solely for internal research and client advisory workflows. Customer retains all right, title, and intellectual property ownership in Customer Documents uploaded to the workspace.'
          },
          {
            heading: 'CLAUSE 2: CONFIDENTIALITY AND DATA PROTECTION',
            body: 'Each party shall safeguard Confidential Information using at least reasonable care and never less than industry-standard encryption at rest and in transit. Provider shall not use Customer Documents to train public foundation models without explicit prior written consent from Customer.'
          }
        ]
      },
      {
        blocks: [
          {
            heading: 'CLAUSE 3: INDEMNIFICATION AND LIMITATION OF LIABILITY',
            body: 'Provider shall indemnify Customer against third-party intellectual property infringement claims arising directly from Customer authorized use of the Platform. Except for breaches of confidentiality, indemnification obligations, or willful misconduct, either party aggregate liability under this Agreement shall not exceed the total fees paid by Customer in the twelve (12) months preceding the claim.'
          },
          {
            heading: 'CLAUSE 4: TERMINATION, NOTICE AND CURE, AND ARBITRATION',
            body: 'Either party may terminate for material breach upon thirty (30) days written notice and cure period if the breach remains uncured. Any unresolved dispute shall be referred to binding arbitration seated in New Delhi in accordance with the Arbitration and Conciliation Rules, and governed by substantive contract law without regard to conflict-of-law principles.'
          }
        ]
      }
    ]
  },
  {
    filename: '03-digital-evidence-and-procedure-act-extract.pdf',
    headerBanner: 'EDUCATIONAL SAMPLE STATUTE | MODEL DIGITAL EVIDENCE CODE',
    pages: [
      {
        blocks: [
          {
            heading: 'THE ELECTRONIC EVIDENCE AND PROCEDURAL SAFEGUARDS ACT, 2024',
            body: 'An Act to standardize the admissibility, authentication, and chain of custody of electronic records and AI-assisted document productions in civil and criminal proceedings.'
          },
          {
            heading: 'CHAPTER I: SHORT TITLE AND ADMISSIBILITY',
            body: 'Section 1. Short Title and Commencement. This Act may be cited as the Electronic Evidence and Procedural Safeguards Act, 2024. Section 4. Admissibility of Electronic Records. Notwithstanding anything in general procedural rules, information contained in an electronic record printed or reproduced on optical or solid-state media shall be deemed a primary document when accompanied by a hash-verified integrity certificate.'
          }
        ]
      },
      {
        blocks: [
          {
            heading: 'CHAPTER II: CERTIFICATION AND CHAIN OF CUSTODY',
            body: 'Section 7. Mandatory Certificate of Origin. Every secondary electronic record tendered in evidence shall be accompanied by a signed declaration identifying the device, cryptographic SHA-256 digest at seizure, and continuous chain of custody logs. Section 8. Burden of Proof on Tampering. Where a verified hash certificate is produced, the party alleging alteration bears the evidentiary burden to demonstrate material manipulation.'
          },
          {
            heading: 'CHAPTER III: JUDICIAL NOTICE OF VERIFIED CITATIONS',
            body: 'Section 12. Automated Research Tools. Counsel relying upon computer-assisted retrieval systems remain personally responsible for verifying the authenticity of every judicial precedent and statutory citation submitted before any court.'
          }
        ]
      }
    ]
  }
];

async function run(): Promise<void> {
  const outDir = path.resolve(process.cwd(), '..', 'sample-docs');
  await fs.mkdir(outDir, { recursive: true });
  for (const spec of SAMPLE_LEGAL_SPECS) {
    const buffer = await buildPdfFromSpec(spec);
    await fs.writeFile(path.join(outDir, spec.filename), buffer);
    console.log(`Generated ${spec.filename} (${buffer.length} bytes)`);
  }
}

if (process.argv[1]?.includes('generateSampleDocs')) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
