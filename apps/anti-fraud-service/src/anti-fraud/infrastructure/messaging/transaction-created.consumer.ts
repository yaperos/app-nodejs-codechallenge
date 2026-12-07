import { Controller, Logger } from '@nestjs/common';
import { Ctx, EventPattern, KafkaContext, Payload } from '@nestjs/microservices';
import { InvalidMessageError, MessageRetrier, type MessageRetryOptions } from '@app/common';
import { Topics, TransactionStatus } from '@app/contracts';
import { EvaluateTransactionUseCase } from '../../application/evaluate-transaction/evaluate-transaction.use-case';
import type { FraudDecision } from '../../domain/fraud-decision';
import { toTransactionCreatedMessage } from './transaction-created.message';

// An invalid message goes straight to the DLT. Other errors (Kafka down) are retried first.
const RETRY_OPTIONS: MessageRetryOptions = {
  deadLetterTopic: Topics.TRANSACTION_CREATED_DLT,
  isPermanent: (error) => error instanceof InvalidMessageError,
};

@Controller()
export class TransactionCreatedConsumer {
  private readonly logger = new Logger(TransactionCreatedConsumer.name);

  constructor(
    private readonly evaluateTransaction: EvaluateTransactionUseCase,
    private readonly retrier: MessageRetrier,
  ) {}

  // <string> is needed so @Ctx() KafkaContext compiles
  @EventPattern<string>(Topics.TRANSACTION_CREATED)
  async handle(@Payload() payload: unknown, @Ctx() context: KafkaContext): Promise<void> {
    await this.retrier.run(context, RETRY_OPTIONS, async () => {
      const { command, eventId } = toTransactionCreatedMessage(payload);
      const decision = await this.evaluateTransaction.execute(command);
      this.logDecision(command.transactionExternalId, eventId, decision);
    });
  }

  private logDecision(
    transactionExternalId: string,
    eventId: string,
    decision: FraudDecision,
  ): void {
    if (decision.status === TransactionStatus.REJECTED) {
      this.logger.log(
        `Transaction ${transactionExternalId} rejected by ${decision.rule}: ${decision.reason} (event ${eventId})`,
      );
      return;
    }
    this.logger.log(`Transaction ${transactionExternalId} approved (event ${eventId})`);
  }
}
