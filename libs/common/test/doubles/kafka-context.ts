import { KafkaContext } from '@nestjs/microservices';
import { Topics } from '@app/contracts';
import type { Consumer, KafkaMessage, Producer } from 'kafkajs';

// Fake KafkaContext (partition 2, offset 42). The value is already decoded, like in Nest.
export function kafkaContext(
  value: unknown,
  topic: string = Topics.TRANSACTION_VALIDATED,
): KafkaContext {
  const message = {
    key: '01a2494a-93e9-7837-a0be-977f7a750646',
    value,
    offset: '42',
    timestamp: '0',
    attributes: 0,
    headers: {},
  } as unknown as KafkaMessage;

  return new KafkaContext([
    message,
    2,
    topic,
    {} as Consumer,
    () => Promise.resolve(),
    {} as Producer,
  ]);
}
