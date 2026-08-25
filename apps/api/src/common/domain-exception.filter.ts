import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  BookingNotFoundError,
  ConcurrentStatusChangeError,
  InvalidStatusTransitionError,
} from '../modules/campaigns/status-engine.errors';
import { EditionNotBookableError } from '../modules/pricing/pricing.errors';
import { BookingAccessDeniedError } from '../modules/campaigns/bookings.errors';
import {
  CreativeNotFoundError,
  CreativeNotLockedError,
  CreativeRequestExistsError,
  CreativeVersionImmutableError,
  UnsupportedCreativeFormatError,
} from '../modules/creatives/creatives.errors';
import {
  ApprovalAlreadyDecidedError,
  NoApprovalTierError,
  SelfApprovalBeyondLimitError,
} from '../modules/approvals/approvals.errors';
import {
  InvalidWebhookSignatureError,
  PaymentAmountMismatchError,
} from '../modules/payments/payments.errors';
import {
  InvoiceAlreadyIssuedError,
  NoCommissionRuleError,
} from '../modules/finance/finance.errors';
import {
  FileTooLargeError,
} from '../modules/storage/storage.service';
import { UnsupportedFileTypeError } from '../modules/storage/magic-bytes';
import {
  BookingNotCancellableError,
  NoCancellationPolicyError,
  RefundAlreadyProcessedError,
  RefundNotApprovedError,
} from '../modules/cancellations/cancellations.errors';
import { RefundCalculationError } from '../modules/cancellations/refund-calculator';
import { MultiPartnerBookingError } from '../modules/release-orders/release-orders.errors';
import {
  ImportChangedError,
  InvalidBandSetError,
  InvalidWorkbookError,
  InvalidRateError,
  MasterDataInUseError,
  MasterDataNotFoundError,
  NoCurrentRateCardError,
  RateCardEffectiveDateError,
} from '../modules/admin/admin.errors';
import {
  AdExceedsPageError,
  ConcurrentBookingError,
  DateBlockedError,
  NoPageProfileError,
  PageFullError,
  SubmissionCutoffPassedError,
} from '../modules/inventory/inventory.errors';
import {
  AccountDisabledError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
} from '../modules/identity/auth.errors';

/**
 * Maps domain errors to HTTP. Services throw typed domain errors and never
 * import HTTP concerns (AGENTS.md §3.6).
 *
 * Nothing about internals reaches the client: no stack traces, no driver
 * messages, no SQL. Unrecognised errors become a generic 500 and are logged
 * server-side with the correlation id.
 */
interface BodyParserError {
  type: string;
  status: number;
}

/** http-errors thrown by body-parser carry `type` and `status`, not a Nest shape. */
function isBodyParserError(error: unknown): error is BodyParserError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    'status' in error &&
    typeof (error as BodyParserError).type === 'string' &&
    (error as BodyParserError).type.startsWith('entity.')
  );
}

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(DomainExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const correlationId = (request.headers['x-correlation-id'] as string) ?? 'unknown';

    const { status, message } = this.classify(exception);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // Full detail stays in the logs; the client gets a generic message.
      this.logger.error(
        `[${correlationId}] ${request.method} ${request.url} failed`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      statusCode: status,
      message,
      correlationId,
      path: request.url,
    });
  }

  private classify(exception: unknown): { status: number; message: string | string[] } {
    // Body-parser rejections arrive as raw http-errors, not HttpException, so
    // without this they fall through to a generic 500 and the caller has no
    // idea their file was simply too big.
    if (isBodyParserError(exception)) {
      if (exception.type === 'entity.too.large') {
        return {
          status: HttpStatus.PAYLOAD_TOO_LARGE,
          message: 'Request body is too large. Check the upload size limit.',
        };
      }
      return { status: HttpStatus.BAD_REQUEST, message: 'Malformed request body' };
    }

    if (exception instanceof InvalidStatusTransitionError) {
      return { status: HttpStatus.CONFLICT, message: exception.message };
    }
    if (exception instanceof ConcurrentStatusChangeError) {
      return { status: HttpStatus.CONFLICT, message: exception.message };
    }
    if (exception instanceof BookingAccessDeniedError) {
      // 404, not 403: a 403 would confirm the booking exists (I-1, US-MPT-03).
      return { status: HttpStatus.NOT_FOUND, message: 'Booking not found' };
    }
    if (exception instanceof BookingNotFoundError) {
      return { status: HttpStatus.NOT_FOUND, message: 'Booking not found' };
    }
    if (
      exception instanceof InvalidCredentialsError ||
      exception instanceof InvalidRefreshTokenError
    ) {
      // 401 with the service's own message, which is deliberately generic.
      return { status: HttpStatus.UNAUTHORIZED, message: exception.message };
    }
    if (exception instanceof AccountDisabledError) {
      return { status: HttpStatus.FORBIDDEN, message: exception.message };
    }
    if (exception instanceof EditionNotBookableError) {
      return { status: HttpStatus.UNPROCESSABLE_ENTITY, message: exception.message };
    }

    // 422: the request is well-formed but the domain refuses it. Distinct from
    // 400 (malformed) and 409 (state conflict), so clients can tell them apart.
    if (
      exception instanceof CreativeNotLockedError ||
      exception instanceof CreativeVersionImmutableError ||
      exception instanceof NoApprovalTierError ||
      exception instanceof PaymentAmountMismatchError ||
      exception instanceof NoCommissionRuleError ||
      exception instanceof UnsupportedFileTypeError ||
      exception instanceof RefundCalculationError ||
      exception instanceof BookingNotCancellableError ||
      exception instanceof NoCancellationPolicyError ||
      exception instanceof RefundNotApprovedError ||
      exception instanceof MultiPartnerBookingError ||
      exception instanceof UnsupportedCreativeFormatError ||
      exception instanceof AdExceedsPageError ||
      exception instanceof DateBlockedError ||
      exception instanceof SubmissionCutoffPassedError ||
      exception instanceof NoPageProfileError ||
      exception instanceof InvalidRateError ||
      exception instanceof InvalidBandSetError ||
      exception instanceof InvalidWorkbookError ||
      exception instanceof RateCardEffectiveDateError ||
      exception instanceof NoCurrentRateCardError
    ) {
      return { status: HttpStatus.UNPROCESSABLE_ENTITY, message: exception.message };
    }

    if (exception instanceof FileTooLargeError) {
      return { status: HttpStatus.PAYLOAD_TOO_LARGE, message: exception.message };
    }

    if (
      exception instanceof CreativeNotFoundError ||
      exception instanceof MasterDataNotFoundError
    ) {
      return { status: HttpStatus.NOT_FOUND, message: exception.message };
    }

    if (
      exception instanceof CreativeRequestExistsError ||
      exception instanceof ApprovalAlreadyDecidedError ||
      exception instanceof InvoiceAlreadyIssuedError ||
      exception instanceof RefundAlreadyProcessedError ||
      exception instanceof MasterDataInUseError ||
      exception instanceof ImportChangedError
    ) {
      return { status: HttpStatus.CONFLICT, message: exception.message };
    }

    // 409: the request was valid, the space simply went to someone else.
    if (exception instanceof PageFullError || exception instanceof ConcurrentBookingError) {
      return { status: HttpStatus.CONFLICT, message: exception.message };
    }

    if (exception instanceof SelfApprovalBeyondLimitError) {
      return { status: HttpStatus.FORBIDDEN, message: exception.message };
    }

    if (exception instanceof InvalidWebhookSignatureError) {
      // 401: the caller failed to prove it is the gateway.
      return { status: HttpStatus.UNAUTHORIZED, message: 'Invalid signature' };
    }
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const message =
        typeof body === 'object' && body !== null && 'message' in body
          ? ((body as { message: string | string[] }).message ?? exception.message)
          : exception.message;
      return { status: exception.getStatus(), message };
    }
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
  }
}
