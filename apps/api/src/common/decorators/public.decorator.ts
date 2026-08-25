import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opt an endpoint out of authentication. Used sparingly — login and health. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
