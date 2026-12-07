import { ApiProperty } from '@nestjs/swagger';

export class ErrorResponse {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ example: 'Bad Request' })
  error: string;

  @ApiProperty({
    description: 'Always a list, so clients read one shape; validation errors list every problem.',
    type: [String],
    example: ['value must be a positive number'],
  })
  message: string[];

  @ApiProperty({ example: '/api/v1/transactions' })
  path: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-05T15:04:05.123Z' })
  timestamp: string;
}
