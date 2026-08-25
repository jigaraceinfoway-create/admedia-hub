import { Controller, Get, Query } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { EditionSummary, Page } from '@app/types';
import { PrismaService } from '../../prisma/prisma.service';

export class FindEditionsQuery {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  language?: string;

  /** Opaque cursor — the id of the last row from the previous page. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cursor?: string;
}

const PAGE_SIZE = 25;

@Controller('media/publications')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bookable Print outlets (FR-PRT-01).
   *
   * Cursor-paginated and hard-capped: an unbounded list endpoint is how a
   * partner with 50,000 rows takes the API down (AGENTS.md §3.6).
   *
   * Note this returns the SELLING rate only by omission — procurement rate and
   * margin are simply never selected, so they cannot leak (I-2).
   */
  @Get()
  async find(
    @Query() query: FindEditionsQuery,
  ): Promise<Page<EditionSummary>> {
    const rows = await this.prisma.publicationEdition.findMany({
      where: {
        ...(query.city ? { city: { name: { equals: query.city, mode: 'insensitive' } } } : {}),
        ...(query.language
          ? { publication: { language: { equals: query.language, mode: 'insensitive' } } }
          : {}),
      },
      // Fetch one extra row to determine whether another page exists.
      take: PAGE_SIZE + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: { id: 'asc' },
      select: {
        id: true,
        editionName: true,
        circulation: true,
        submissionCutoff: true,
        city: { select: { name: true } },
        publication: { select: { name: true, language: true } },
        rateCards: { where: { status: 'ACTIVE' }, take: 1, select: { id: true } },
      },
    });

    const page = rows.slice(0, PAGE_SIZE);
    return {
      items: page.map((row) => ({
        id: row.id,
        publicationName: row.publication.name,
        editionName: row.editionName,
        city: row.city.name,
        language: row.publication.language,
        circulation: row.circulation,
        submissionCutoff: row.submissionCutoff,
        hasActiveRateCard: row.rateCards.length > 0,
      })),
      nextCursor: rows.length > PAGE_SIZE ? (page[page.length - 1]?.id ?? null) : null,
    };
  }
}
