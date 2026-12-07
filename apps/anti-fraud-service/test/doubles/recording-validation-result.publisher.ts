import {
  type TransactionValidation,
  ValidationResultPublisher,
} from '../../src/anti-fraud/application/ports/validation-result.publisher';

// Saves the published results in memory. failWith() makes publish() fail.
export class RecordingValidationResultPublisher extends ValidationResultPublisher {
  readonly published: TransactionValidation[] = [];
  private failure?: Error;

  failWith(error: Error): void {
    this.failure = error;
  }

  publish(validation: TransactionValidation): Promise<void> {
    if (this.failure) {
      return Promise.reject(this.failure);
    }
    this.published.push(validation);
    return Promise.resolve();
  }
}
