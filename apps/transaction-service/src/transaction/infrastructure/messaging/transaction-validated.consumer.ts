import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { InvalidMessageError, MessageRetrier, type MessageRetryOptions } from '@app/common';
import { Topics } from '@app/contracts';
import {
  StatusUpdateOutcome,
  type UpdateTransactionStatusCommand,
  type UpdateTransactionStatusResult,
} from '../../application/update-transaction-status/update-transaction-status.command';
import { UpdateTransactionStatusUseCase } from '../../application/update-transaction-status/update-transaction-status.use-case';
import { UnsupportedStatusError } from '../../domain/errors';
import { toUpdateTransactionStatusCommand } from './transaction-validated.message';

// An invalid message goes straight to the DLT. Other errors (database down) are retried first.
const RETRY_OPTIONS: MessageRetryOptions = {
  deadLetterTopic: Topics.TRANSACTION_VALIDATED_DLT,
  isPermanent: (error) =>
    error instanceof InvalidMessageError || error instanceof UnsupportedStatusError,
};

@Controller()
export class TransactionValidatedConsumer {
  private readonly logger = new Logger(TransactionValidatedConsumer.name);

  constructor(
    private readonly updateTransactionStatus: UpdateTransactionStatusUseCase,
    private readonly retrier: MessageRetrier,
  ) {}

  // <string> is needed so @Ctx() KafkaContext compiles
  @EventPattern<string>(Topics.TRANSACTION_VALIDATED)
  async handle(@Payload() payload: unknown, @Ctx() context: KafkaContext): Promise<void> {
    await this.retrier.run(context, RETRY_OPTIONS, async () => {
      const command = toUpdateTransactionStatusCommand(payload);
      this.logResult(command, await this.updateTransactionStatus.execute(command));
    });
  }

  private logResult(
    { transactionExternalId, eventId }: UpdateTransactionStatusCommand,
    { outcome, currentStatus }: UpdateTransactionStatusResult,
  ): void {
    switch (outcome) {
      case StatusUpdateOutcome.UPDATED:
        this.logger.log(
          `Transaction ${transactionExternalId} is now ${currentStatus} (event ${eventId})`,
        );
        break;
      case StatusUpdateOutcome.NOT_FOUND:
        this.logger.warn(
          `Ignored event ${eventId}: transaction ${transactionExternalId} does not exist`,
        );
        break;
      case StatusUpdateOutcome.ALREADY_FINAL:
        this.logger.log(
          `Ignored duplicate event ${eventId}: transaction ${transactionExternalId} is already ${currentStatus}`,
        );
        break;
    }
  }
}
