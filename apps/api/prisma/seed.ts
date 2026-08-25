/* eslint-disable no-console */
/**
 * Seed data — AGENTS.md §6.4.
 *
 * The bar is a stack someone can click through: every dashboard and report must
 * render with real content, and the tenancy-isolation tests must have two
 * partners with overlapping data to actually isolate.
 *
 * Credentials are printed at the end and never committed (§1.3 rule 6).
 */
import { hashSync } from 'bcryptjs';
import {
  AdTypeCode,
  ApprovalType,
  BookingStatus,
  CommissionModel,
  CreditTerms,
  PrismaClient,
  PrintColour,
  RuleCategory,
  RuleKind,
  TaskTeam,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();

// Dev-only password. Real credentials are generated per environment.
const DEV_PASSWORD = 'AdMedia!Dev1';
const BCRYPT_ROUNDS = 12; // FR-SEC-01 floor

/** Fixed clock: a seed that shifts with the wall clock makes tests order-dependent. */
const SEED_TODAY = new Date('2026-09-01T00:00:00.000Z');
const d = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

async function reset(): Promise<void> {
  // Order matters: children before parents. Append-only tables are truncated
  // here ONLY because this is a local seed of a throwaway database.
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.task.deleteMany();
  await prisma.document.deleteMany();
  await prisma.creditNote.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.invoiceItem.deleteMany();
  await prisma.paymentEvent.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.commission.deleteMany();
  await prisma.partnerSettlement.deleteMany();
  await prisma.commissionSlab.deleteMany();
  await prisma.commissionRule.deleteMany();
  await prisma.publicationProof.deleteMany();
  await prisma.publicationSchedule.deleteMany();
  await prisma.mediaConfirmation.deleteMany();
  await prisma.releaseOrder.deleteMany();
  await prisma.creativeApproval.deleteMany();
  await prisma.creativeVersion.deleteMany();
  await prisma.creativeRequest.deleteMany();
  await prisma.approvalRequest.deleteMany();
  await prisma.approvalThreshold.deleteMany();
  await prisma.quoteItem.deleteMany();
  await prisma.quote.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.slaTarget.deleteMany();
  await prisma.pageInventory.deleteMany();
  await prisma.pageProfile.deleteMany();
  await prisma.adSize.deleteMany();
  await prisma.cancellationBand.deleteMany();
  await prisma.portalPolicy.deleteMany();
  await prisma.statusHistory.deleteMany();
  await prisma.bookingItem.deleteMany();
  await prisma.campaignBooking.deleteMany();
  await prisma.campaign.deleteMany();
  await prisma.rateRule.deleteMany();
  await prisma.rateCard.deleteMany();
  await prisma.publicationEdition.deleteMany();
  await prisma.publication.deleteMany();
  await prisma.mediaPartner.deleteMany();
  await prisma.advertiser.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();
  await prisma.city.deleteMany();
  await prisma.state.deleteMany();
  await prisma.adType.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.taxRule.deleteMany();
}

/**
 * Standard Print rate rules. Every one of these is master data precisely so a
 * premium change needs no code change (I-10, US-ADM-02).
 */
function rateRules(rateCardId: string) {
  return [
    // Position premiums (FR-PRT-04)
    { code: 'position:ANY_PAGE', label: 'Any Page', category: RuleCategory.POSITION, kind: RuleKind.PERCENT, value: '0' },
    { code: 'position:PAGE_3', label: 'Page 3', category: RuleCategory.POSITION, kind: RuleKind.PERCENT, value: '25' },
    { code: 'position:BACK_PAGE', label: 'Back Page', category: RuleCategory.POSITION, kind: RuleKind.PERCENT, value: '60' },
    { code: 'position:FRONT_PAGE', label: 'Front Page', category: RuleCategory.POSITION, kind: RuleKind.PERCENT, value: '100' },
    // Colour multipliers
    { code: 'colour:BW', label: 'Black & White', category: RuleCategory.COLOUR, kind: RuleKind.MULTIPLIER, value: '1' },
    { code: 'colour:TWO_COLOUR', label: '2-Colour', category: RuleCategory.COLOUR, kind: RuleKind.MULTIPLIER, value: '1.2' },
    { code: 'colour:FOUR_COLOUR', label: '4-Colour', category: RuleCategory.COLOUR, kind: RuleKind.MULTIPLIER, value: '1.4' },
    // Date premiums
    { code: 'date:SUNDAY', label: 'Sunday edition', category: RuleCategory.DATE, kind: RuleKind.PERCENT, value: '15' },
    { code: 'date:FESTIVAL', label: 'Festival edition', category: RuleCategory.DATE, kind: RuleKind.PERCENT, value: '35' },
  ].map((r) => ({ ...r, rateCardId }));
}

async function main(): Promise<void> {
  await reset();

  // ─── Master data ──────────────────────────────────────────────────────────
  const gujarat = await prisma.state.create({ data: { name: 'Gujarat' } });
  const maharashtra = await prisma.state.create({ data: { name: 'Maharashtra' } });
  const ahmedabad = await prisma.city.create({ data: { name: 'Ahmedabad', stateId: gujarat.id } });
  const surat = await prisma.city.create({ data: { name: 'Surat', stateId: gujarat.id } });
  const mumbai = await prisma.city.create({ data: { name: 'Mumbai', stateId: maharashtra.id } });

  const adTypes = await Promise.all(
    (
      [
        [AdTypeCode.CLASSIFIED_TEXT, 'Classified — Text'],
        [AdTypeCode.CLASSIFIED_DISPLAY, 'Classified — Display'],
        [AdTypeCode.DISPLAY, 'Display'],
        [AdTypeCode.RECRUITMENT, 'Recruitment'],
        [AdTypeCode.PROPERTY, 'Property'],
        [AdTypeCode.MATRIMONIAL, 'Matrimonial'],
        [AdTypeCode.OBITUARY, 'Obituary'],
        [AdTypeCode.TENDER, 'Tender'],
        [AdTypeCode.EDUCATION, 'Education'],
        [AdTypeCode.GOVERNMENT, 'Government'],
      ] as const
    ).map(([code, label]) => prisma.adType.create({ data: { code, label } })),
  );
  const displayAdType = adTypes.find((a) => a.code === AdTypeCode.DISPLAY)!;

  await prisma.holiday.createMany({
    data: [
      { date: d('2026-10-20'), name: 'Diwali', isBlocked: false },
      { date: d('2026-08-15'), name: 'Independence Day', isBlocked: true },
      { date: d('2026-03-04'), name: 'Holi', isBlocked: false },
    ],
  });

  // GST rate is an SRS §9.2 OPEN ITEM — seeded as configuration with a clearly
  // labelled default, never hard-coded in pricing code (AGENTS.md §1.2).
  await prisma.taxRule.createMany({
    data: [
      {
        code: 'tax:CGST',
        label: 'CGST @ 9% [DEFAULT — pending Finance sign-off, SRS §9.2]',
        kind: RuleKind.PERCENT,
        value: '9',
        effectiveFrom: d('2026-01-01'),
      },
      {
        code: 'tax:SGST',
        label: 'SGST @ 9% [DEFAULT — pending Finance sign-off, SRS §9.2]',
        kind: RuleKind.PERCENT,
        value: '9',
        effectiveFrom: d('2026-01-01'),
      },
    ],
  });

  // Approval matrix tiers (FR-APR-03). SRS §9.2 lists these percentages as
  // UNCONFIRMED, so they are seeded as clearly-labelled defaults rather than
  // hard-coded anywhere in the application (I-10).
  await prisma.approvalThreshold.createMany({
    data: [
      { type: ApprovalType.DISCOUNT, minValue: '0', maxValue: '5', approverRole: UserRole.SALES_EXECUTIVE, label: 'Discount up to 5% [DEFAULT — pending sign-off, SRS §9.2]' },
      { type: ApprovalType.DISCOUNT, minValue: '5', maxValue: '10', approverRole: UserRole.PORTAL_ADMIN, label: 'Discount 5–10% [DEFAULT — pending sign-off, SRS §9.2]' },
      { type: ApprovalType.DISCOUNT, minValue: '10', maxValue: null, approverRole: UserRole.PORTAL_OWNER, label: 'Discount above 10% [DEFAULT — pending sign-off, SRS §9.2]' },
      { type: ApprovalType.REFUND, minValue: '0', maxValue: '25000', approverRole: UserRole.FINANCE, label: 'Refund up to ₹25,000 [DEFAULT]' },
      { type: ApprovalType.REFUND, minValue: '25000', maxValue: null, approverRole: UserRole.PORTAL_OWNER, label: 'Refund above ₹25,000 [DEFAULT]' },
      { type: ApprovalType.CANCELLATION, minValue: '0', maxValue: null, approverRole: UserRole.PORTAL_ADMIN, label: 'Any cancellation [DEFAULT]' },
      { type: ApprovalType.PRICE_OVERRIDE, minValue: '0', maxValue: null, approverRole: UserRole.PORTAL_OWNER, label: 'Any manual price override [DEFAULT]' },
      { type: ApprovalType.CREDIT, minValue: '0', maxValue: null, approverRole: UserRole.FINANCE, label: 'Credit terms [DEFAULT]' },
      { type: ApprovalType.COMMISSION_CHANGE, minValue: '0', maxValue: null, approverRole: UserRole.PORTAL_OWNER, label: 'Commission change [DEFAULT]' },
    ],
  });

  // SLA targets are also an SRS §9.2 open item (FR-TSK-02).
  await prisma.slaTarget.createMany({
    data: [
      { taskType: 'ADMIN_REVIEW', team: TaskTeam.BOOKING, targetHours: 2 },
      { taskType: 'FIRST_CREATIVE_DRAFT', team: TaskTeam.DESIGN, targetHours: 8 },
      { taskType: 'MEDIA_CONFIRMATION', team: TaskTeam.MEDIA_COORDINATION, targetHours: 24 },
      { taskType: 'INVOICE_ISSUE', team: TaskTeam.FINANCE, targetHours: 48 },
    ],
  });

  // Cancellation policy (FR-CAN-01). Bands count DOWN from the publication
  // date. Portal-wide defaults (mediaPartnerId null); a partner may override.
  // Percentages are SRS §9.2 open items, so they are labelled defaults (I-10).
  await prisma.cancellationBand.createMany({
    data: [
      { mediaPartnerId: null, minDaysBefore: 0, maxDaysBefore: 2, percentage: '50' },
      { mediaPartnerId: null, minDaysBefore: 2, maxDaysBefore: 7, percentage: '25' },
      { mediaPartnerId: null, minDaysBefore: 7, maxDaysBefore: null, percentage: '10' },
    ],
  });
  await prisma.portalPolicy.create({
    data: {
      key: 'CANCELLATION_FEE_PERCENT',
      value: '2',
      label: 'Portal cancellation fee, 2% of gross [DEFAULT — pending sign-off, SRS §9.2]',
    },
  });

  // Standard size presets (FR-PRT-03).
  //
  // SRS GAP: the specification lists an ad_sizes master but never states the
  // dimensions. Every value below is a PLACEHOLDER on an 8-column x 4 cm grid
  // with a 50 cm page depth, and must be replaced with the publisher's real
  // rate-card sizes before launch (I-10 — these are data, not code).
  await prisma.adSize.createMany({
    data: [
      { code: 'CLASSIFIED_2X5', label: '2 col x 5 cm [UNCONFIRMED placeholder]', widthCm: '8', heightCm: '5' },
      { code: 'SMALL_3X10', label: '3 col x 10 cm [UNCONFIRMED placeholder]', widthCm: '12', heightCm: '10' },
      { code: 'QUARTER_PAGE', label: 'Quarter page [UNCONFIRMED placeholder]', widthCm: '16', heightCm: '25' },
      { code: 'HALF_PAGE_H', label: 'Half page horizontal [UNCONFIRMED placeholder]', widthCm: '32', heightCm: '25' },
      { code: 'FULL_PAGE', label: 'Full page [UNCONFIRMED placeholder]', widthCm: '32', heightCm: '50', isFullPage: true },
    ],
  });

  // ─── Portal organization and staff ────────────────────────────────────────
  const portalOrg = await prisma.organization.create({
    data: { kind: 'PORTAL', name: 'AdMedia Hub (Portal)' },
  });
  const passwordHash = hashSync(DEV_PASSWORD, BCRYPT_ROUNDS);
  const staff = await Promise.all(
    (
      [
        ['owner@admediahub.test', 'Priya Owner', UserRole.PORTAL_OWNER],
        ['admin@admediahub.test', 'Arjun Admin', UserRole.PORTAL_ADMIN],
        ['sales@admediahub.test', 'Sneha Sales', UserRole.SALES_EXECUTIVE],
        ['design@admediahub.test', 'Dev Designer', UserRole.DESIGNER],
        ['finance@admediahub.test', 'Farah Finance', UserRole.FINANCE],
      ] as const
    ).map(([email, fullName, role]) =>
      prisma.user.create({
        data: { email, fullName, role, passwordHash, organizationId: portalOrg.id },
      }),
    ),
  );
  const admin = staff.find((u) => u.role === UserRole.PORTAL_ADMIN)!;

  // ─── Advertisers: one prepaid, one on credit ──────────────────────────────
  const advertiserOrg = await prisma.organization.create({
    data: { kind: 'ADVERTISER', name: 'Sunrise Retail Pvt Ltd' },
  });
  await prisma.user.createMany({
    data: [
      {
        email: 'admin@sunriseretail.test',
        fullName: 'Rhea Company-Admin',
        role: UserRole.ADVERTISER_ADMIN,
        passwordHash,
        organizationId: advertiserOrg.id,
      },
      {
        email: 'user@sunriseretail.test',
        fullName: 'Kabir Marketing',
        role: UserRole.ADVERTISER_USER,
        passwordHash,
        organizationId: advertiserOrg.id,
      },
    ],
  });

  const prepaidAdvertiser = await prisma.advertiser.create({
    data: {
      organizationId: advertiserOrg.id,
      advertiserType: 'COMPANY',
      companyName: 'Sunrise Retail Pvt Ltd',
      gstin: '24AAACS1234A1ZP',
      pan: 'AAACS1234A',
      billingAddress: 'CG Road, Ahmedabad, Gujarat 380009',
      industry: 'Retail',
      creditTerms: CreditTerms.PREPAID,
    },
  });
  const creditAdvertiser = await prisma.advertiser.create({
    data: {
      organizationId: advertiserOrg.id,
      advertiserType: 'AGENCY',
      companyName: 'Meridian Media Agency',
      gstin: '27AAACM5678B1Z9',
      billingAddress: 'Andheri East, Mumbai, Maharashtra 400069',
      industry: 'Advertising',
      creditTerms: CreditTerms.NET30,
    },
  });

  // ─── Two media partners with OVERLAPPING data ─────────────────────────────
  // Both publish an Ahmedabad edition. That overlap is what gives the tenancy
  // isolation suite (I-1) something real to isolate.
  const partnerSpecs = [
    {
      org: 'Bennett Media Group',
      partner: 'Bennett Media Group',
      publications: [
        { name: 'Times of India', language: 'English', editions: [
          { city: ahmedabad, name: 'Ahmedabad', circulation: 420_000, rate: '150.00', cost: '108.00' },
          { city: mumbai, name: 'Mumbai', circulation: 980_000, rate: '310.00', cost: '232.50' },
        ] },
        { name: 'Economic Times', language: 'English', editions: [
          { city: ahmedabad, name: 'Ahmedabad', circulation: 96_000, rate: '210.00', cost: '157.50' },
          { city: mumbai, name: 'Mumbai', circulation: 240_000, rate: '365.00', cost: '281.05' },
        ] },
      ],
    },
    {
      org: 'Lok Prakashan Ltd',
      partner: 'Lok Prakashan Ltd',
      publications: [
        { name: 'Gujarat Samachar', language: 'Gujarati', editions: [
          { city: ahmedabad, name: 'Ahmedabad', circulation: 510_000, rate: '92.50', cost: '64.75' },
          { city: surat, name: 'Surat', circulation: 245_000, rate: '71.00', cost: '51.12' },
        ] },
        { name: 'Divya Bhaskar', language: 'Gujarati', editions: [
          { city: ahmedabad, name: 'Ahmedabad', circulation: 465_000, rate: '88.00', cost: '61.60' },
          { city: surat, name: 'Surat', circulation: 198_000, rate: '66.50', cost: '47.88' },
        ] },
      ],
    },
  ];

  const editionIndex: { id: string; label: string; partner: string }[] = [];
  const partnerIds: string[] = [];

  for (const spec of partnerSpecs) {
    const org = await prisma.organization.create({
      data: { kind: 'MEDIA_PARTNER', name: spec.org },
    });
    await prisma.user.create({
      data: {
        email: `ops@${spec.org.toLowerCase().replace(/[^a-z]+/g, '')}.test`,
        fullName: `${spec.org} Operator`,
        role: UserRole.PARTNER_OPERATOR,
        passwordHash,
        organizationId: org.id,
      },
    });
    const partner = await prisma.mediaPartner.create({
      data: { organizationId: org.id, partnerName: spec.partner, mediaType: 'PRINT' },
    });
    partnerIds.push(partner.id);

    for (const pub of spec.publications) {
      const publication = await prisma.publication.create({
        data: { mediaPartnerId: partner.id, name: pub.name, language: pub.language },
      });
      for (const ed of pub.editions) {
        const edition = await prisma.publicationEdition.create({
          data: {
            publicationId: publication.id,
            cityId: ed.city.id,
            editionName: ed.name,
            circulation: ed.circulation,
            submissionCutoff: '17:00',
          },
        });

        // A superseded v1 card is retained alongside the active v2 (I-3, I-4):
        // historical bookings must still reprice against the card they locked.
        const v1 = await prisma.rateCard.create({
          data: {
            editionId: edition.id,
            version: 1,
            status: 'EXPIRED',
            effectiveFrom: d('2025-04-01'),
            effectiveTo: d('2025-12-31'),
            publishedRate: ed.rate,
            procurementRate: ed.cost,
            sellingRate: ed.rate,
          },
        });
        await prisma.rateRule.createMany({ data: rateRules(v1.id) });

        const v2 = await prisma.rateCard.create({
          data: {
            editionId: edition.id,
            version: 2,
            status: 'ACTIVE',
            effectiveFrom: d('2026-01-01'),
            effectiveTo: null,
            publishedRate: ed.rate,
            procurementRate: ed.cost,
            sellingRate: ed.rate,
          },
        });
        await prisma.rateRule.createMany({ data: rateRules(v2.id) });

        // Page geometry (column-centimetres).
        //
        // SRS GAP: no page geometry is specified. 8 columns x 4 cm on a 50 cm
        // page is a PLACEHOLDER typical of Indian broadsheets — replace with
        // the publisher's actual grid.
        await prisma.pageProfile.create({
          data: {
            editionId: edition.id,
            columnsPerPage: 8,
            columnWidthCm: '4',
            pageHeightCm: '50',
          },
        });

        editionIndex.push({
          id: edition.id,
          label: `${pub.name} — ${ed.name}`,
          partner: spec.partner,
        });
      }
    }
  }

  // A commission rule per partner, and between them every model the SRS defines
  // (§6.4: "a commission rule per partner covering all four models").
  const [bennettId, lokId] = partnerIds;
  if (bennettId && lokId) {
    // Bennett: MARGIN — the portal keeps selling minus procurement.
    await prisma.commissionRule.create({
      data: {
        mediaPartnerId: bennettId,
        model: CommissionModel.MARGIN,
        value: '0',
        effectiveFrom: d('2026-01-01'),
      },
    });
    // Lok Prakashan: SLAB — tiered by booking value.
    const slabRule = await prisma.commissionRule.create({
      data: {
        mediaPartnerId: lokId,
        model: CommissionModel.SLAB,
        value: '0',
        effectiveFrom: d('2026-01-01'),
      },
    });
    await prisma.commissionSlab.createMany({
      data: [
        { commissionRuleId: slabRule.id, minAmount: '0', maxAmount: '50000', percentage: '10' },
        { commissionRuleId: slabRule.id, minAmount: '50000', maxAmount: '200000', percentage: '12.5' },
        { commissionRuleId: slabRule.id, minAmount: '200000', maxAmount: null, percentage: '15' },
      ],
    });
    // Superseded PERCENTAGE and FIXED rules, retained so all four models are
    // represented and the historical configuration stays inspectable (I-3).
    await prisma.commissionRule.createMany({
      data: [
        {
          mediaPartnerId: bennettId,
          model: CommissionModel.PERCENTAGE,
          value: '12.5',
          effectiveFrom: d('2025-04-01'),
          effectiveTo: d('2025-12-31'),
          isActive: false,
        },
        {
          mediaPartnerId: lokId,
          model: CommissionModel.FIXED,
          value: '2500',
          effectiveFrom: d('2025-04-01'),
          effectiveTo: d('2025-12-31'),
          isActive: false,
        },
      ],
    });
  }

  // ─── Bookings spread across the lifecycle ─────────────────────────────────
  // Every dashboard and report needs content, so seed one booking per major
  // status rather than a handful of drafts.
  const lifecycle: BookingStatus[] = [
    BookingStatus.DRAFT,
    BookingStatus.SUBMITTED,
    BookingStatus.CREATIVE_IN_PROGRESS,
    BookingStatus.AWAITING_PAYMENT,
    BookingStatus.SCHEDULED,
    BookingStatus.COMPLETED,
    BookingStatus.SETTLED,
  ];

  const campaign = await prisma.campaign.create({
    data: {
      reference: 'ADV-2026-000123',
      advertiserId: prepaidAdvertiser.id,
      name: 'Sunrise Diwali Festival Sale',
      objective: 'Drive footfall to Ahmedabad and Surat stores over Diwali',
      startDate: d('2026-09-15'),
      endDate: d('2026-10-25'),
    },
  });
  const agencyCampaign = await prisma.campaign.create({
    data: {
      reference: 'ADV-2026-000124',
      advertiserId: creditAdvertiser.id,
      name: 'Meridian Q4 Recruitment Drive',
      startDate: d('2026-09-01'),
      endDate: d('2026-11-30'),
    },
  });

  let campaignTotal = 0;
  for (const [i, status] of lifecycle.entries()) {
    const edition = editionIndex[i % editionIndex.length]!;
    const rateCard = await prisma.rateCard.findFirstOrThrow({
      where: { editionId: edition.id, status: 'ACTIVE' },
    });

    // Deliberately simple, reproducible figures — the real arithmetic is the
    // pricing engine's job and is covered by its own suite.
    const width = 10;
    const height = 4 + i;
    const area = width * height;
    const base = Number(rateCard.sellingRate) * area;
    const premium = base * 0.25; // Page 3
    const discount = 0;
    const serviceFee = 0;
    const taxable = base + premium - discount + serviceFee;
    const tax = taxable * 0.18;
    const selling = taxable + tax;
    const partnerCost = Number(rateCard.procurementRate) * area;

    const r2 = (n: number): string => n.toFixed(2);
    const useAgency = i % 3 === 2;

    const booking = await prisma.campaignBooking.create({
      data: {
        reference: `PRINT-${String(i + 1).padStart(3, '0')}`,
        campaignId: useAgency ? agencyCampaign.id : campaign.id,
        mediaType: 'PRINT',
        adTypeId: displayAdType.id,
        status,
        colour: i % 2 === 0 ? PrintColour.FOUR_COLOUR : PrintColour.BW,
        publicationDate: new Date(SEED_TODAY.getTime() + (i + 1) * 86_400_000),
        basePrice: r2(base),
        premium: r2(premium),
        discount: r2(discount),
        creativeFee: '0.00',
        serviceFee: r2(serviceFee),
        tax: r2(tax),
        sellingPrice: r2(selling),
        partnerCost: r2(partnerCost),
        portalMargin: r2(selling - partnerCost - tax),
      },
    });

    await prisma.bookingItem.create({
      data: {
        bookingId: booking.id,
        editionId: edition.id,
        rateCardId: rateCard.id,
        widthCm: r2(width),
        heightCm: r2(height),
        quantity: area.toFixed(4),
        baseAmount: r2(base),
        premium: r2(premium),
        discount: r2(discount),
        lineTotal: r2(base + premium - discount),
        partnerCost: r2(partnerCost),
      },
    });

    // Seed the history a booking in this status would genuinely have.
    await prisma.statusHistory.create({
      data: {
        bookingId: booking.id,
        previousStatus: status === BookingStatus.DRAFT ? null : BookingStatus.DRAFT,
        newStatus: status,
        changedById: admin.id,
        remarks: 'Seeded for local development',
      },
    });

    if (!useAgency) campaignTotal += selling;
  }

  await prisma.campaign.update({
    where: { id: campaign.id },
    data: { totalValue: campaignTotal.toFixed(2) },
  });

  // ─── Report ───────────────────────────────────────────────────────────────
  const counts = {
    organizations: await prisma.organization.count(),
    users: await prisma.user.count(),
    advertisers: await prisma.advertiser.count(),
    mediaPartners: await prisma.mediaPartner.count(),
    editions: await prisma.publicationEdition.count(),
    rateCards: await prisma.rateCard.count(),
    rateRules: await prisma.rateRule.count(),
    bookings: await prisma.campaignBooking.count(),
    approvalTiers: await prisma.approvalThreshold.count(),
    commissionRules: await prisma.commissionRule.count(),
    slaTargets: await prisma.slaTarget.count(),
    cancellationBands: await prisma.cancellationBand.count(),
    adSizes: await prisma.adSize.count(),
    pageProfiles: await prisma.pageProfile.count(),
  };

  console.log('\nSeed complete:');
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(16)} ${v}`);
  console.log('\nSign in with any of these (local development only):');
  console.log('  owner@admediahub.test        Portal Owner');
  console.log('  admin@admediahub.test        Portal Admin');
  console.log('  sales@admediahub.test        Sales Executive');
  console.log('  design@admediahub.test       Designer');
  console.log('  finance@admediahub.test      Finance');
  console.log('  admin@sunriseretail.test     Advertiser Company Admin');
  console.log('  user@sunriseretail.test      Advertiser User');
  console.log('  ops@bennettmediagroup.test   Partner Operator (Bennett)');
  console.log('  ops@lokprakashanltd.test     Partner Operator (Lok Prakashan)');
  console.log(`\n  password: ${DEV_PASSWORD}`);
  console.log('\nBoth partners publish an Ahmedabad edition — that overlap is what');
  console.log('the tenancy-isolation suite (I-1) exercises.');
  console.log('\nUNCONFIRMED placeholders needing sign-off before launch:');
  console.log('  - GST rates (SRS §9.2)');
  console.log('  - approval-matrix thresholds (SRS §9.2)');
  console.log('  - SLA targets (SRS §9.2)');
  console.log('  - cancellation charge bands (SRS §9.2)');
  console.log('  - ad size presets and page geometry (SRS GAP: never specified)\n');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
