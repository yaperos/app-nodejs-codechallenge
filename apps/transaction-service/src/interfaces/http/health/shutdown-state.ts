import { Injectable } from '@nestjs/common';

/**
 * Set when the process starts shutting down. From then on readiness answers 503, so the load
 * balancer stops sending new requests while the ones in flight finish.
 */
@Injectable()
export class ShutdownState {
  private draining = false;

  get isDraining(): boolean {
    return this.draining;
  }

  startDraining(): void {
    this.draining = true;
  }
}
